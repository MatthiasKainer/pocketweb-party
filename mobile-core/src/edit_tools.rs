//! Small, composable edit tools. Preview and commit use the same validated interpreter.
use super::{design,validate,validate_text,read_plan,write_plan,plan_to_json,current_snapshot,slugify_page,own_pages,SitePlan,Page,Section};
use serde::Deserialize;
use serde_json::{json,Value};
use std::path::Path;

// The same declaration defines the JSON discriminator and runtime tool registry.
macro_rules! tools {
    ($($variant:ident => $name:literal {$($field:tt)*}),* $(,)?) => {
        #[derive(Debug,Deserialize)]
        #[serde(tag="tool",deny_unknown_fields)]
        pub(super) enum EditTool{
            $(#[serde(rename=$name)] $variant{$($field)*},)*
        }
        const TOOL_NAMES:&[&str]=&[$($name),*];
    }
}
tools!{
    AddPage => "add_page" {name:String},
    SetText => "set_text" {target:String,value:String},
    ReplaceText => "replace_text" {target:String,from:String,to:String},
    SetPalette => "set_palette" {scope:String,background:String,#[serde(default)] foreground:Option<String>,#[serde(default)] accent:Option<String>,#[serde(default)] card:Option<String>,#[serde(default,alias="soft")] secondary:Option<String>},
    SetRows => "set_rows" {page:String,index:usize,rows:Vec<Vec<String>>},
    AddSection => "add_section" {page:String,#[serde(default)] index:Option<usize>,#[serde(default)] title:Option<String>,#[serde(default)] text:Option<String>,#[serde(default)] kind:Option<String>,#[serde(default)] rows:Vec<Vec<String>>},
    SetDesign => "set_design" {scope:String,token:String,value:Value},
    SetStyles => "set_styles" {scope:String,styles:design::Styles},
    SetTheme => "set_theme" {theme:String},
    RemovePage => "remove_page" {page:String},
    RemoveSection => "remove_section" {page:String,index:usize},
    MoveSection => "move_section" {page:String,index:usize,to:usize},
    EditMenuItem => "edit_menu_item" {item:String,#[serde(default)] label:Option<String>,#[serde(default)] position:Option<String>,#[serde(default)] anchor:Option<String>},
    DuplicatePage => "duplicate_page" {page:String,#[serde(default)] name:Option<String>},
    RelocateSection => "relocate_section" {page:String,index:usize,to_page:String,position:String,#[serde(default)] anchor:Option<usize>,#[serde(default)] copy:bool},
    SetSectionKind => "set_section_kind" {page:String,index:usize,kind:String},
    SetMedia => "set_media" {page:String,index:usize,#[serde(default)] images:Option<Vec<String>>,#[serde(default)] video:Option<String>,#[serde(default)] clear_video:bool},
    SetAppearance => "set_appearance" {#[serde(default)] layout:Option<String>,#[serde(default)] font:Option<String>,#[serde(default)] radius:Option<String>,#[serde(default)] spacing:Option<String>,#[serde(default)] motion:Option<String>},
    ResetDesign => "reset_design" {scope:String},
    SetLook => "set_look" {#[serde(flatten)] look:super::retro::Look},
    AddFun => "add_fun" {page:String,kind:String,items:Vec<String>,#[serde(default)] title:Option<String>},
    EditEntry => "edit_entry" {entry:String,#[serde(default)] collection:Option<String>,#[serde(default)] position:Option<String>,#[serde(default)] anchor:Option<String>},
}
pub(super) fn registry()->Value{
    let catalog=super::presets::catalog();
    let mut layouts=vec!["grid","stack"];
    layouts.extend(catalog["layouts"].as_array().into_iter().flatten().filter_map(|v|v["id"].as_str()));
    let themes:Vec<&str>=catalog["themes"].as_array().into_iter().flatten().filter_map(|v|v["id"].as_str()).collect();
    json!({"ok":true,"tools":TOOL_NAMES,"layouts":layouts,"themes":themes,"tokens":design::registry(),"look":super::retro::choices()})
}
fn page_mut<'a>(plan:&'a mut SitePlan,slug:&str)->Result<&'a mut Page,String>{
    plan.pages.iter_mut().find(|p|p.slug==slug).ok_or_else(||format!("Unknown page: {slug}"))
}
fn section_mut<'a>(page:&'a mut Page,index:&str)->Result<&'a mut Section,String>{
    let i=index.parse::<usize>().map_err(|_|"Invalid section number")?;
    page.sections.get_mut(i).ok_or_else(||"Unknown section".into())
}
fn text(target:&str,value:String,plan:&mut SitePlan)->Result<(),String>{
    let parts:Vec<&str>=target.split(':').collect();
    match parts.as_slice(){
        ["site","title"]=>plan.title=value,
        ["site","tagline"]=>plan.tagline=value,
        [slug,"title"]=>page_mut(plan,slug)?.title=value,
        [slug,"heading"]=>page_mut(plan,slug)?.heading=value,
        [slug,"intro"]=>page_mut(plan,slug)?.intro=value,
        [slug,"section",index,"title"]=>section_mut(page_mut(plan,slug)?,index)?.title=value,
        [slug,"section",index,"text"]=>section_mut(page_mut(plan,slug)?,index)?.text=value,
        _=>return Err(format!("Unknown text target: {target}"))
    }
    Ok(())
}
fn get_text<'a>(plan:&'a SitePlan,target:&str)->Result<&'a str,String>{
    let parts:Vec<&str>=target.split(':').collect();
    if parts.as_slice()==["site","title"]{return Ok(&plan.title)}
    if parts.as_slice()==["site","tagline"]{return Ok(&plan.tagline)}
    let page=plan.pages.iter().find(|p|Some(p.slug.as_str())==parts.first().copied()).ok_or_else(||format!("Unknown text target: {target}"))?;
    match parts.as_slice(){
        [_,"title"]=>Ok(&page.title),
        [_,"heading"]=>Ok(&page.heading),
        [_,"intro"]=>Ok(&page.intro),
        [_,"section",index,field]=>{
            let section=page.sections.get(index.parse::<usize>().map_err(|_|"Invalid section number")?).ok_or("Unknown section")?;
            match *field{"title"=>Ok(&section.title),"text"=>Ok(&section.text),_=>Err(format!("Unknown text target: {target}"))}
        }
        _=>Err(format!("Unknown text target: {target}"))
    }
}
fn replace_text(plan:&mut SitePlan,target:&str,from:&str,to:&str)->Result<(),String>{
    let old=get_text(plan,target)?;
    let needle=from.trim();
    if needle.is_empty(){return Err("Specify the text to replace.".into())}
    let folded=old.to_ascii_lowercase();
    let bracketed=format!("[{}]",needle.to_ascii_lowercase());
    let plain=needle.to_ascii_lowercase();
    let find=if folded.contains(&bracketed){&bracketed}else{&plain};
    let mut matches=folded.match_indices(find.as_str());
    let (start,_)=matches.next().ok_or("The requested text is not in this field.")?;
    if matches.next().is_some(){return Err("The text occurs more than once; select the exact text to replace.".into())}
    let updated=format!("{}{}{}",&old[..start],to,&old[start+find.len()..]);
    text(target,updated,plan)
}
fn rgb(hex:&str)->Result<[u8;3],String>{
    if hex.len()!=7||!hex.starts_with('#')||!hex.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit){return Err("Use a six-digit hex color (#RRGGBB).".into())}
    Ok([u8::from_str_radix(&hex[1..3],16).unwrap(),u8::from_str_radix(&hex[3..5],16).unwrap(),u8::from_str_radix(&hex[5..7],16).unwrap()])
}
fn mix_color(base:[u8;3],other:u8,t:f64)->String{
    let channel=|i:usize|((base[i] as f64*(1.0-t)+other as f64*t).round()) as u8;
    format!("#{:02x}{:02x}{:02x}",channel(0),channel(1),channel(2))
}
pub(super) fn palette(styles:&mut design::Styles,scope:&str,bg:String,fg:Option<String>,accent:Option<String>,card:Option<String>,secondary:Option<String>)->Result<(),String>{
    let base=rgb(&bg)?;
    // Generate a coherent tonal palette from the exact requested hue, never
    // snap to a named theme. Explicit component colors take precedence.
    let ink=super::readable_ink("#000000",&bg);
    let dark=ink=="#ffffff";
    let card=card.unwrap_or_else(||mix_color(base,255,if dark{0.13}else{0.55}));
    let secondary=secondary.unwrap_or_else(||mix_color(base,if dark{255}else{0},if dark{0.24}else{0.10}));
    let accent=accent.unwrap_or_else(||mix_color(base,if dark{255}else{0},if dark{0.80}else{0.68}));
    for (key,value) in [("page.background",bg),("page.color",fg.unwrap_or(ink)),("accent.color",accent),("card.background",card),("secondary.background",secondary)]{
        design::set(styles,scope,key.into(),json!(value))?;
    }
    Ok(())
}
fn design_scope<'a>(plan:&'a mut SitePlan,scope:&str)->Result<(&'a mut design::Styles,&'static str),String>{
    let parts:Vec<&str>=scope.split(':').collect();
    match parts.as_slice(){
        ["site"]=>Ok((&mut plan.design.styles,"site")),
        ["page",slug]=>Ok((&mut page_mut(plan,slug)?.styles,"page")),
        ["section",slug,index]=>Ok((&mut section_mut(page_mut(plan,slug)?,index)?.styles,"section")),
        _=>Err("Design scope must be site, page:<slug>, or section:<slug>:<index>".into())
    }
}
/// Reorder only root-page slots; preserve page identity, children and their order.
fn edit_menu_item(plan:&mut SitePlan,item:&str,label:Option<String>,position:Option<String>,anchor:Option<String>)->Result<(),String>{
    let slots:Vec<usize>=plan.pages.iter().enumerate().filter_map(|(i,p)|p.parent.is_none().then_some(i)).collect();
    let from=slots.iter().position(|&i|plan.pages[i].slug==item)
        .ok_or_else(||format!("Unknown navigation menu item: {item}. Choose a root page, not a content entry."))?;
    if label.is_none()&&position.is_none(){return Err("Specify a menu label or a position to change.".into())}
    if let Some(ref value)=label{validate_text(value,70,"navigation title")?;}
    let to=match position.as_deref(){
        None=>{
            if anchor.is_some(){return Err("An anchor requires position before or after.".into())}
            from
        },
        Some("first"|"last")=>{
            if anchor.is_some(){return Err("First and last do not take an anchor.".into())}
            if position.as_deref()==Some("first"){0}else{slots.len()-1}
        },
        Some("before"|"after")=>{
            let anchor=anchor.as_deref().ok_or("Choose another menu item as the anchor.")?;
            let at=slots.iter().position(|&i|plan.pages[i].slug==anchor)
                .ok_or_else(||format!("Unknown navigation anchor: {anchor}"))?;
            if from==at{return Err("A menu item cannot move before or after itself.".into())}
            // Anchor's index after removing the moved item.
            let adjusted=if at>from{at-1}else{at};
            adjusted+if position.as_deref()==Some("after"){1}else{0}
        },
        Some(other)=>return Err(format!("Invalid menu position: {other}. Use first, last, before or after.")),
    };
    // Older plans without a canonical home slug use their first page as "/".
    // Do not silently change which page existing public links resolve to.
    if from!=to&&!plan.pages.iter().any(|p|p.slug=="home")&&(slots[from]==0||slots[to]==0){
        return Err("Cannot change the first menu item on a legacy site without a home slug; its public home URL would change.".into())
    }
    if let Some(value)=label{plan.pages[slots[from]].title=value;}
    if from<to{
        for i in from..to{plan.pages.swap(slots[i],slots[i+1]);}
    }else{
        for i in (to..from).rev(){plan.pages.swap(slots[i],slots[i+1]);}
    }
    Ok(())
}
/// All section moves/copies use the destination's original slots and symbolic
/// placement. The source's content, media and scoped styles move together.
fn relocate_section(plan:&mut SitePlan,page:&str,index:usize,to_page:&str,position:&str,anchor:Option<usize>,copy:bool)->Result<(),String>{
    let source=plan.pages.iter().position(|p|p.slug==page).ok_or("Unknown source page")?;
    let dest=plan.pages.iter().position(|p|p.slug==to_page).ok_or("Unknown destination page")?;
    let section=plan.pages[source].sections.get(index).ok_or("Unknown source section")?.clone();
    let count=plan.pages[dest].sections.len();
    let mut at=match position{
        "first"|"last"=>{
            if anchor.is_some(){return Err("First and last do not take a section anchor.".into())}
            if position=="first"{0}else{count}
        },
        "before"|"after"=>{
            let a=anchor.ok_or("Choose a destination section as the anchor.")?;
            if a>=count{return Err(format!("Unknown destination section {a}; page has {count} sections"))}
            if !copy&&source==dest&&a==index{return Err("Cannot move a section relative to itself.".into())}
            a+if position=="after"{1}else{0}
        },
        _=>return Err("Use section position first, last, before or after.".into()),
    };
    if section.kind=="collection"&&source!=dest&&!copy&&plan.pages.iter().any(|p|p.parent.as_deref()==Some(page)){
        return Err("Move the collection entries before moving their collection section.".into());
    }
    if !copy{
        plan.pages[source].sections.remove(index);
        if source==dest&&at>index{at-=1;}
    }
    plan.pages[dest].sections.insert(at,section);
    Ok(())
}
/// Only reuse assets already attached somewhere in the current site's plan.
/// New device files must go through the user-controlled media picker.
fn set_media(plan:&mut SitePlan,page:&str,index:usize,images:Option<Vec<String>>,video:Option<String>,clear_video:bool)->Result<(),String>{
    if images.is_none()&&video.is_none()&&!clear_video{return Err("Provide images, video, or clear_video.".into())}
    if video.is_some()&&clear_video{return Err("Choose a video or clear it, not both.".into())}
    if let Some(ref photos)=images{
        if photos.len()>12{return Err("A gallery can hold at most 12 photos.".into())}
        let mut seen=std::collections::HashSet::new();
        for photo in photos{
            if !seen.insert(photo){return Err("Choose each photo only once.".into())}
            if !plan.pages.iter().flat_map(|p|p.sections.iter()).any(|s|s.image.as_ref()==Some(photo)||s.images.contains(photo)){
                return Err("Unknown site photo. Select an existing photo or use the media picker.".into())
            }
        }
    }
    if let Some(ref path)=video{
        if !plan.pages.iter().flat_map(|p|p.sections.iter()).any(|s|s.video.as_ref()==Some(path)){
            return Err("Unknown site video. Select an existing video or use the media picker.".into())
        }
    }
    let section=page_mut(plan,page)?.sections.get_mut(index).ok_or("Unknown section")?;
    if section.kind=="collection"{return Err("Collection listings cannot contain attached media.".into())}
    if let Some(photos)=images{section.image=photos.first().cloned();section.images=photos;}
    if clear_video{section.video=None;}else if let Some(path)=video{section.video=Some(path);}
    Ok(())
}
fn edit_entry(plan:&mut SitePlan,entry:&str,collection:Option<String>,position:Option<String>,anchor:Option<String>)->Result<(),String>{
    let from=plan.pages.iter().position(|p|p.slug==entry&&p.parent.is_some()).ok_or("Choose an existing collection entry.")?;
    let old_parent=plan.pages[from].parent.clone().unwrap();
    let dest=collection.as_deref().unwrap_or(&old_parent);
    if !plan.pages.iter().any(|p|p.slug==dest&&p.parent.is_none()&&p.sections.iter().any(|s|s.kind=="collection")){
        return Err("Choose a navigation page with a collection section. Add a collection first if needed.".into())
    }
    let placement=position.as_deref().unwrap_or("first");
    if position.is_none()&&dest==old_parent{return Err("Choose a new collection or entry position.".into())}
    match placement{
        "first"|"last"=>if anchor.is_some(){return Err("First and last do not take an entry anchor.".into())},
        "before"|"after"=>{
            let a=anchor.as_deref().ok_or("Choose an entry anchor.")?;
            if a==entry||!plan.pages.iter().any(|p|p.slug==a&&p.parent.as_deref()==Some(dest)){return Err("Choose a different anchor entry in the destination collection.".into())}
        },
        _=>return Err("Use entry position first, last, before or after.".into()),
    }
    let mut moved=plan.pages.remove(from);
    moved.parent=Some(dest.into());
    // The collection renderer lists entries in reverse storage order.
    let at=match placement{
        "first"=>plan.pages.iter().rposition(|p|p.parent.as_deref()==Some(dest)).map(|i|i+1).unwrap_or(plan.pages.len()),
        "last"=>plan.pages.iter().position(|p|p.parent.as_deref()==Some(dest)).unwrap_or(plan.pages.len()),
        "before"|"after"=>{
            let i=plan.pages.iter().position(|p|Some(p.slug.as_str())==anchor.as_deref()).ok_or("Unknown entry anchor")?;
            i+if placement=="before"{1}else{0}
        },
        _=>unreachable!(),
    };
    plan.pages.insert(at,moved);
    Ok(())
}
fn apply(plan:&mut SitePlan,tool:EditTool)->Result<(),String>{
    match tool{
        EditTool::AddPage{name}=>{
            let name=name.trim().to_owned();
            validate_text(&name,70,"page name")?;
            if own_pages(plan)>=6{return Err("Maximum six navigation pages".into())}
            let slug=unique_slug(plan,&name);
            plan.pages.push(Page{slug,title:name.clone(),heading:name,intro:super::words(plan).get("new.introHere"),sections:vec![],styles:Default::default(),parent:None,content_type:None,guests:Vec::new()});
        }
        EditTool::SetText{target,value}=>text(&target,value,plan)?,
        EditTool::ReplaceText{target,from,to}=>replace_text(plan,&target,&from,&to)?,
        EditTool::SetPalette{scope,background,foreground,accent,card,secondary}=>{
            let (styles,kind)=design_scope(plan,&scope)?;
            if kind=="section"{return Err("Use card.background for a single section.".into())}
            palette(styles,kind,background,foreground,accent,card,secondary)?;
        }
        EditTool::SetRows{page,index,rows}=>{
            let section=page_mut(plan,&page)?.sections.get_mut(index).ok_or("Unknown section")?;
            section.rows=super::check_rows(&section.kind,&rows)?;
        }
        EditTool::AddSection{page,index,title,text,kind,rows}=>{
            let kind=kind.unwrap_or_else(||"text".into());
            // A list comes with its entries; its heading is the usual one when none is given.
            let heading=super::kit_defaults(&kind,super::words(plan)).map(|(title,_)|title);
            let list=heading.is_some();
            if list&&rows.is_empty(){return Err(format!("A {kind} block needs its entries."))}
            let rows=super::check_rows(&kind,&rows)?;
            let p=page_mut(plan,&page)?;
            if kind=="collection"{
                if p.parent.is_some()||p.sections.iter().any(|s|s.kind=="collection"){return Err("A navigation page can have one collection.".into())}
            }else if p.sections.iter().filter(|s|s.kind!="collection"&&!super::retro::is_toy(&s.kind)).count()>=5{return Err("Maximum five content sections per page".into())}
            let index=index.unwrap_or(p.sections.len());
            if index>p.sections.len(){return Err(format!("Invalid section insertion position {index}; page {page} has {} content sections. To reorder navigation use edit_menu_item.",p.sections.len()))}
            if !list&&!matches!(kind.as_str(),"text"|"contact"|"collection"|"prose"){return Err("Use the media picker for media sections.".into())}
            let section=Section{
                title:title.or(heading).unwrap_or_else(||if kind=="contact"{"Contact".into()}else{"New section".into()}),
                text:text.unwrap_or_else(||if list{String::new()}else if kind=="contact"{"Add your contact details.".into()}else{"Write your text here.".into()}),
                kind,image:None,video:None,images:vec![],rows,styles:Default::default()
            };
            p.sections.insert(index,section);
        }
        EditTool::SetDesign{scope,token,value}=>{
            let (styles,kind)=design_scope(plan,&scope)?;
            design::set(styles,kind,token,value)?;
        }
        EditTool::SetStyles{scope,styles:updates}=>{
            if updates.is_empty()||updates.len()>48{return Err("Specify 1 to 48 style tokens.".into())}
            let (styles,kind)=design_scope(plan,&scope)?;
            let mut next=styles.clone();
            for (key,value) in updates{design::set(&mut next,kind,key,value)?;}
            *styles=next;
        }
        EditTool::SetTheme{theme}=>{
            if super::presets::palette(&theme).is_none(){return Err("Unknown theme".into())}
            // The chosen theme is a fallback. User-owned overrides survive.
            plan.theme=theme;
        }
        EditTool::SetLook{look}=>super::retro::apply(plan,look)?,
        EditTool::AddFun{page,kind,items,title}=>{
            let rows=super::retro::rows_from(&kind,items);
            super::retro::add(plan,&page,&kind,rows,title.unwrap_or_default())?;
        }
        EditTool::EditMenuItem{item,label,position,anchor}=>edit_menu_item(plan,&item,label,position,anchor)?,
        EditTool::DuplicatePage{page,name}=>{
            let mut duplicate=plan.pages.iter().find(|p|p.slug==page).ok_or("Unknown page to duplicate")?.clone();
            let title=name.unwrap_or_else(||super::clip_chars(&format!("{} copy",duplicate.title),70,"Page copy"));
            validate_text(&title,70,"page name")?;
            duplicate.slug=unique_slug(plan,&title);
            duplicate.title=title;
            // Keep the content and assets, but don't recursively duplicate entries.
            plan.pages.push(duplicate);
        }
        EditTool::RelocateSection{page,index,to_page,position,anchor,copy}=>relocate_section(plan,&page,index,&to_page,&position,anchor,copy)?,
        EditTool::SetSectionKind{page,index,kind}=>{
            if !matches!(kind.as_str(),"text"|"contact"|"collection"|"prose"|"gallery"){return Err("Choose text, contact, collection, prose or gallery.".into())}
            let section=page_mut(plan,&page)?.sections.get_mut(index).ok_or("Unknown section")?;
            if kind=="gallery"&&section.image.is_none()&&section.images.is_empty(){return Err("A gallery needs photos. Choose existing media or use the media picker.".into())}
            section.kind=kind;
        }
        EditTool::SetMedia{page,index,images,video,clear_video}=>set_media(plan,&page,index,images,video,clear_video)?,
        EditTool::SetAppearance{layout,font,radius,spacing,motion}=>{
            if layout.is_none()&&font.is_none()&&radius.is_none()&&spacing.is_none()&&motion.is_none(){return Err("Specify at least one appearance setting.".into())}
            // A layout is seen again: it replaces the world that laid the page out.
            if let Some(v)=layout{plan.design.layout=Some(v);plan.design.styles.remove("page.layout");plan.design.styles.remove("page.world");}
            if let Some(v)=font{plan.design.font=Some(v);}
            if let Some(v)=radius{plan.design.radius=Some(v);}
            if let Some(v)=spacing{plan.design.spacing=Some(v);}
            if let Some(v)=motion{plan.design.motion=Some(v);}
        }
        EditTool::ResetDesign{scope}=>{
            if scope=="site"{
                let layout=plan.design.layout.take();
                plan.design=super::DesignTokens{layout,..Default::default()};
            }else{
                let (styles,_)=design_scope(plan,&scope)?;
                styles.clear();
            }
        }
        EditTool::EditEntry{entry,collection,position,anchor}=>edit_entry(plan,&entry,collection,position,anchor)?,
        EditTool::RemovePage{page}=>{
            if page=="home"||(!plan.pages.iter().any(|p|p.slug=="home")&&plan.pages.first().is_some_and(|p|p.slug==page)){return Err("Cannot remove the home page".into())}
            if plan.pages.iter().any(|p|p.parent.as_deref()==Some(page.as_str())){return Err("Move or remove the collection entries before deleting their page.".into())}
            let n=plan.pages.len();
            plan.pages.retain(|p|p.slug!=page);
            if plan.pages.len()==n{return Err("Unknown page".into())}
        }
        EditTool::RemoveSection{page,index}=>{
            let p=page_mut(plan,&page)?;
            if index>=p.sections.len(){return Err("Unknown section".into())}
            p.sections.remove(index);
        }
        EditTool::MoveSection{page,index,to}=>{
            let p=page_mut(plan,&page)?;
            if index>=p.sections.len()||to>=p.sections.len(){return Err(format!("Invalid section move {index} to {to}; page {page} has {} content sections. To reorder navigation use edit_menu_item.",p.sections.len()))}
            let s=p.sections.remove(index);p.sections.insert(to,s);
        }
    }
    validate(plan)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct ContentDraft{
    #[serde(default)] parent:Option<String>,
    collection:String,
    content_type:String,
    title:String,
    intro:String,
    #[serde(default)] sections:Vec<ContentSlot>,
    #[serde(default)] source_images:Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ContentSlot{title:String,text:String,#[serde(default)] kind:Option<String>}
fn unique_slug(plan:&SitePlan,raw:&str)->String{
    let stem=slugify_page(raw);
    let stem=if stem.is_empty(){"entry".into()}else{stem};
    let mut slug=stem.clone();
    let mut i=2;
    while plan.pages.iter().any(|p|p.slug==slug)||matches!(slug.as_str(),"home"|"site"|"pages"|"search"|"assets"|"style"|"manifest"|"collections"){
        slug=format!("{stem}-{i}");i+=1;
    }
    slug
}
pub(super) fn create_content(root:&Path,draft:ContentDraft,commit:bool)->Result<Value,String>{
    let mut plan=read_plan(root)?;
    validate_text(&draft.title,70,"content title")?;
    validate_text(&draft.collection,70,"collection name")?;
    if draft.source_images.len()>3{return Err("Choose up to three source photos.".into())}
    let mut seen=std::collections::HashSet::new();
    for photo in &draft.source_images{
        if !seen.insert(photo){return Err("Choose each source photo only once.".into())}
        if !plan.pages.iter().flat_map(|p|p.sections.iter()).any(|s|s.image.as_ref()==Some(photo)||s.images.contains(photo)){
            return Err("A source photo is no longer attached to this site.".into())
        }
        super::validate_media_path(photo,false)?;
        if !root.join("site").join(photo).is_file(){return Err("A source photo is missing on this device.".into())}
    }
    if draft.sections.len()>5{return Err("A content page can hold five sections.".into())}
    if plan.pages.iter().filter(|p|p.parent.is_some()).count()>=200{return Err("Maximum 200 content pages.".into())}
    // Resolve or create a navigation page. Preserve existing content, including
    // older posts stored as sections. Never replace a page with the same title.
    let parent=if let Some(slug)=draft.parent{
        if !plan.pages.iter().any(|p|p.slug==slug&&p.parent.is_none()){return Err("Choose an existing navigation page.".into())}
        slug
    }else if let Some(p)=plan.pages.iter().find(|p|p.parent.is_none()&&(p.slug==slugify_page(&draft.collection)||p.title.eq_ignore_ascii_case(&draft.collection))){
        p.slug.clone()
    }else{
        let name=draft.collection.trim().to_owned();
        if own_pages(&plan)>=6{return Err("Choose an existing navigation page for this collection.".into())}
        let slug=unique_slug(&plan,&name);
        plan.pages.push(Page{slug:slug.clone(),title:name.clone(),heading:name,intro:"Browse the entries below.".into(),sections:vec![],styles:Default::default(),parent:None,content_type:None,guests:Vec::new()});
        slug
    };
    let p=page_mut(&mut plan,&parent)?;
    if !p.sections.iter().any(|s|s.kind=="collection"){
        p.sections.push(Section{title:draft.collection.clone(),text:"Browse the latest entries.".into(),kind:"collection".into(),image:None,video:None,images:vec![],rows:vec![],styles:Default::default()});
    }
    let slug=unique_slug(&plan,&format!("{}-{}",parent,draft.title));
    // Structure first. Then fill the new entry with the standard text and
    // section tools. Commit once, so undo removes exactly this new entry.
    plan.pages.push(Page{slug:slug.clone(),title:draft.title.clone(),heading:draft.title.clone(),intro:draft.title.clone(),sections:vec![],styles:Default::default(),parent:Some(parent),content_type:Some(draft.content_type),guests:Vec::new()});
    let intro=if draft.intro.trim().is_empty(){draft.title}else{draft.intro};
    apply(&mut plan,EditTool::SetText{target:format!("{slug}:intro"),value:intro})?;
    for slot in draft.sections{
        if slot.text.trim().is_empty(){continue}
        apply(&mut plan,EditTool::AddSection{page:slug.clone(),index:None,rows:vec![],title:Some(slot.title),text:Some(slot.text),kind:Some(if slot.kind.as_deref()==Some("prose"){"prose".into()}else{"text".into()})})?;
    }
    if !draft.source_images.is_empty(){
        let page=page_mut(&mut plan,&slug)?;
        if page.sections.is_empty(){
            page.sections.push(Section{title:"Source photos".into(),text:"Photos from the site owner.".into(),kind:"gallery".into(),image:None,video:None,images:vec![],rows:vec![],styles:Default::default()});
        }
        let section=&mut page.sections[0];
        section.image=draft.source_images.first().cloned();
        section.images=draft.source_images;
    }
    validate(&plan)?;
    if commit{write_plan(root,&plan)?;}
    Ok(json!({"ok":true,"changed":true,"pageSlug":slug,"plan":plan_to_json(&plan)}))
}
pub(super) fn transaction(root:&Path,commands:Vec<EditTool>,commit:bool)->Result<Value,String>{
    if commands.is_empty()||commands.len()>24{return Err("Expected 1 to 24 edit tools".into())}
    let mut plan=read_plan(root)?;
    for (i,tool) in commands.into_iter().enumerate(){
        apply(&mut plan,tool).map_err(|e|format!("Tool {}: {e}",i+1))?;
    }
    // A staged preview must pass the same validator as a commit.
    validate(&plan).map_err(|e|format!("Invalid staged site: {e}"))?;
    let snapshot=plan_to_json(&plan);
    let changed=current_snapshot(root)?!=snapshot;
    if commit&&changed{write_plan(root,&plan)?;}
    Ok(json!({"ok":true,"changed":changed,"plan":snapshot}))
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::{fs,time::{SystemTime,UNIX_EPOCH}};
    fn root()->std::path::PathBuf{
        let path=std::env::temp_dir().join(format!("pocket-tools-{}-{}",std::process::id(),SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&path).unwrap();
        super::super::run(path.to_str().unwrap(),"generate",r#"{"schema":"pocketweb.site.v2","title":"Site","tagline":"Hi","pages":[{"slug":"home","title":"Home","heading":"Hello","intro":"Welcome","sections":[]},{"slug":"about","title":"About","heading":"About","intro":"About us","sections":[]}]}"#).unwrap();
        path
    }
    #[test]
    fn interviews_append_content_and_paginate_without_overwriting(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        for n in 1..=7{
            let draft=json!({"collection":"Blog","content_type":"blog-post","title":format!("Post {n}"),"intro":format!("Summary {n}"),"sections":[{"title":"Story","text":format!("Article {n}")}]});
            super::super::run(r,"content_create",&draft.to_string()).unwrap();
        }
        let after=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        let pages=after["pages"].as_array().unwrap();
        assert_eq!(pages.len(),10);
        assert_eq!(pages.iter().filter(|p|p["parent"]=="blog").count(),7);
        let blog=fs::read_to_string(root.join("site/pages/blog.html")).unwrap();
        let older=fs::read_to_string(root.join("site/collections/blog/2.html")).unwrap();
        assert!(blog.contains("Post 7")&&blog.contains("/collections/blog/2.html"));
        assert!(!blog.contains("Post 1"));
        assert!(older.contains("Post 1")&&older.contains("/pages/blog.html"));
        let first=fs::read_to_string(root.join("site/pages/blog-post-1.html")).unwrap();
        assert!(first.contains("Article 1")&&first.contains("Back to Blog"));
        assert!(!fs::read_to_string(root.join("site/index.html")).unwrap().contains("blog-post-1.html"));
        super::super::run(r,"save",&after.to_string()).unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],after);
        super::super::run(r,"undo","{}").unwrap();
        assert!(!root.join("site/pages/blog-post-7.html").exists());
        assert!(!root.join("site/collections/blog/2.html").exists());
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"]["pages"].as_array().unwrap().len(),9);
        assert_eq!(before["pages"][0],after["pages"][0]);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn palette_soft_alias_and_content_preview_do_not_change_saved_state(){
        let root=root();let r=root.to_str().unwrap();
        let before=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        let palette=r##"[{"tool":"set_palette","scope":"page:home","background":"#000000","card":"#252525","soft":"#404040"}]"##;
        let preview=super::super::run(r,"tools_preview",palette).unwrap();
        assert_eq!(preview["plan"]["pages"][0]["styles"]["secondary.background"],"#404040");
        assert_eq!(preview["plan"]["pages"][0]["styles"]["page.background"],"#000000");
        let draft=r#"{"collection":"Blog","content_type":"blog-post","title":"Draft","intro":"An article in progress.","sections":[{"title":"The story","text":"This is a generated paragraph."}]}"#;
        let entry=super::super::run(r,"content_preview",draft).unwrap();
        assert_eq!(entry["plan"]["pages"][3]["title"],"Draft");
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        assert!(!root.join("site/pages/blog-draft.html").exists());
        super::super::run(r,"content_create",draft).unwrap();
        assert!(root.join("site/pages/blog-draft.html").exists());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn exact_header_and_palette_tools_preserve_preferences_across_themes(){
        let root=root();let r=root.to_str().unwrap();
        let tools=r##"[{"tool":"set_text","target":"site:title","value":"Portfolio - [Your Name]"},{"tool":"replace_text","target":"site:title","from":"your name","to":"vanilla"},{"tool":"set_palette","scope":"site","background":"#000000"},{"tool":"set_theme","theme":"warm"}]"##;
        super::super::run(r,"tools_commit",tools).unwrap();
        let p=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(p["title"],"Portfolio - vanilla");
        assert_eq!(p["design"]["styles"]["page.background"],"#000000");
        assert_eq!(p["design"]["styles"]["card.background"],"#212121");
        assert_eq!(p["design"]["styles"]["page.color"],"#ffffff");
        assert_eq!(p["theme"],"warm");
        super::super::run(r,"tools_commit",r##"[{"tool":"set_palette","scope":"page:about","background":"#ffe066"}]"##).unwrap();
        let p=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(p["pages"][1]["styles"]["page.background"],"#ffe066");
        assert_eq!(p["design"]["styles"]["page.background"],"#000000");
        fs::remove_dir_all(root).unwrap();
    }
    fn menu_fixture(root:&str)->Value{
        let plan=json!({"schema":"pocketweb.site.v2","title":"My Portfolio","tagline":"Creative projects","pages":[
            {"slug":"home","title":"Projects","heading":"Projects","intro":"Projects intro","sections":[{"title":"Project one","text":"First project","kind":"text","image":"media/photo.jpg","styles":{"card.radius":4}}]},
            {"slug":"portfolio","title":"Portfolio","heading":"Work","intro":"My work","sections":[]},
            {"slug":"portfolio-2","title":"Portfolio","heading":"About Me","intro":"Welcome","sections":[{"title":"Interests","text":"My interests","kind":"text"}]},
            {"slug":"blog","title":"Blog","heading":"Blog","intro":"Updates","sections":[{"title":"Posts","text":"Read posts","kind":"collection"}]},
            {"slug":"old-post","title":"First article","heading":"First article","intro":"First","parent":"blog","content_type":"blog-post","sections":[]},
            {"slug":"new-post","title":"New article","heading":"New article","intro":"New","parent":"blog","content_type":"blog-post","sections":[]}
        ]});
        super::super::run(root,"save",&plan.to_string()).unwrap();
        super::super::run(root,"plan","{}").unwrap()["plan"].clone()
    }
    #[test]
    fn composable_design_changes_preview_and_publish_independently_per_page(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=menu_fixture(r);
        let calls=r##"[
          {"tool":"set_styles","scope":"page:portfolio-2","styles":{"page.layout":"stack","page.background":"#000033","page.pattern":"stars","page.pattern_color":"#ffffff","heading.font":"handwritten","hero.art":"hide","nav.link_border_style":"outset","nav.link_border_width":3,"card.border.style":"double","card.border.width":4,"card.radius":0,"card.shadow":"neon"}},
          {"tool":"set_styles","scope":"section:portfolio-2:0","styles":{"section.span":"full","card.layout":"media-top"}}
        ]"##;
        let staged=super::super::run(r,"tools_preview",calls).unwrap()["plan"].clone();
        assert_eq!(staged["pages"][2]["styles"]["page.pattern"],"stars");
        assert_eq!(staged["pages"][0],before["pages"][0]);
        assert_eq!(staged["pages"][2]["heading"],before["pages"][2]["heading"]);
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        super::super::run(r,"tools_commit",calls).unwrap();
        let html=fs::read_to_string(root.join("site/pages/portfolio-2.html")).unwrap();
        assert!(html.contains("data-layout=\"stack\""));
        assert!(!html.contains("<div class=\"art\""));
        assert!(html.contains("data-card-layout=\"media-top\""));
        let css=fs::read_to_string(root.join("site/pages/portfolio-2.css")).unwrap();
        assert!(css.contains("radial-gradient"));
        assert!(css.contains("Comic Sans"));
        assert!(css.contains("--pw-section-span:1 / -1"));
        assert!(super::super::run(r,"tools_preview",r#"[{"tool":"set_styles","scope":"site","styles":{"page.pattern":"url(https://evil.example)"}}]"#).is_err());
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn article_reuses_an_existing_source_photo_without_editing_the_original_page(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=menu_fixture(r);
        fs::create_dir_all(root.join("site/media")).unwrap();
        fs::write(root.join("site/media/photo.jpg"),b"test attachment").unwrap();
        let draft=json!({"collection":"Blog","parent":"blog","content_type":"blog-post","title":"A new article","intro":"A new perspective","sections":[{"title":"Details","text":"The article text.","kind":"prose"}],"source_images":["media/photo.jpg"]});
        let staged=super::super::run(r,"content_preview",&draft.to_string()).unwrap();
        let child=staged["plan"]["pages"].as_array().unwrap().last().unwrap();
        assert_eq!(child["parent"],"blog");
        assert_eq!(child["sections"][0]["image"],"media/photo.jpg");
        assert_eq!(staged["plan"]["pages"][0],before["pages"][0]);
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        super::super::run(r,"content_create",&draft.to_string()).unwrap();
        let mut bad=draft.clone();bad["source_images"]=json!(["media/unknown.jpg"]);
        assert!(super::super::run(r,"content_preview",&bad.to_string()).is_err());
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn menu_edit_renames_second_duplicate_and_moves_it_to_end_without_changing_content(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=menu_fixture(r);
        let calls=r#"[{"tool":"edit_menu_item","item":"portfolio-2","label":"About","position":"last"}]"#;
        let staged=super::super::run(r,"tools_preview",calls).unwrap()["plan"].clone();
        let items:Vec<_>=staged["pages"].as_array().unwrap().iter().filter(|p|p["parent"].is_null()).map(|p|p["slug"].as_str().unwrap()).collect();
        assert_eq!(items,vec!["home","portfolio","blog","portfolio-2"]);
        let renamed=&staged["pages"][3];
        assert_eq!(renamed["title"],"About");
        assert_eq!(renamed["heading"],"About Me");
        assert_eq!(renamed["sections"],before["pages"][2]["sections"]);
        assert_eq!(staged["title"],before["title"]);
        assert_eq!(staged["pages"][4],before["pages"][4]);
        assert_eq!(staged["pages"][5],before["pages"][5]);
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        super::super::run(r,"tools_commit",calls).unwrap();
        let html=fs::read_to_string(root.join("site/index.html")).unwrap();
        let menu=html.split("<nav").nth(1).unwrap().split("</nav>").next().unwrap();
        assert!(menu.find("/pages/blog.html").unwrap()<menu.find("/pages/portfolio-2.html").unwrap());
        assert!(menu.contains(">About</a>"));
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],staged);
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn capability_tools_cover_layout_sections_media_and_collections_in_one_transaction(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=menu_fixture(r);
        let calls=r#"[
            {"tool":"edit_menu_item","item":"portfolio-2","position":"before","anchor":"portfolio"},
            {"tool":"relocate_section","page":"home","index":0,"to_page":"portfolio","position":"first","copy":true},
            {"tool":"set_media","page":"portfolio-2","index":0,"images":["media/photo.jpg"]},
            {"tool":"set_section_kind","page":"portfolio-2","index":0,"kind":"gallery"},
            {"tool":"relocate_section","page":"portfolio-2","index":0,"to_page":"portfolio","position":"before","anchor":0},
            {"tool":"duplicate_page","page":"portfolio","name":"Archive"},
            {"tool":"add_section","page":"archive","kind":"collection","title":"Archive entries","text":"Browse entries"},
            {"tool":"edit_entry","entry":"new-post","collection":"archive","position":"first"},
            {"tool":"set_appearance","layout":"editorial","font":"serif"},
            {"tool":"reset_design","scope":"section:archive:1"}
        ]"#;
        let staged=super::super::run(r,"tools_preview",calls).unwrap()["plan"].clone();
        let pages=staged["pages"].as_array().unwrap();
        let find=|slug:&str|pages.iter().find(|p|p["slug"].as_str()==Some(slug)).unwrap();
        assert_eq!(find("portfolio")["sections"][0]["kind"],"gallery");
        assert_eq!(find("portfolio")["sections"][0]["image"],"media/photo.jpg");
        assert_eq!(find("portfolio")["sections"][1]["styles"]["card.radius"],4);
        assert!(find("portfolio-2")["sections"].as_array().unwrap().is_empty());
        assert_eq!(find("archive")["sections"][0],find("portfolio")["sections"][0]);
        assert!(find("archive")["sections"][1]["styles"].is_null());
        assert_eq!(find("new-post")["parent"],"archive");
        assert_eq!(find("new-post")["slug"],"new-post");
        assert_eq!(staged["design"]["layout"],"editorial");
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        super::super::run(r,"tools_commit",calls).unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],staged);
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        let invalid=r#"[{"tool":"set_media","page":"home","index":0,"images":["media/not-imported.jpg"]}]"#;
        assert!(super::super::run(r,"tools_preview",invalid).unwrap_err().contains("Unknown site photo"));
        let invalid=r#"[{"tool":"edit_menu_item","item":"old-post","position":"last"}]"#;
        assert!(super::super::run(r,"tools_preview",invalid).unwrap_err().contains("navigation menu item"));
        let registry=super::super::run(r,"edit_registry","{}").unwrap();
        assert_eq!(registry["tools"].as_array().unwrap().len(),TOOL_NAMES.len());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn progressive_navigation_rename_is_validated_and_committed_once(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        let rename=r#"[{"tool":"set_text","target":"about:title","value":"About Me"}]"#;
        let staged=super::super::run(r,"tools_preview",rename).unwrap()["plan"].clone();
        assert_eq!(staged["pages"][1]["title"],"About Me");
        assert_eq!(staged["pages"][1]["heading"],before["pages"][1]["heading"]);
        assert_eq!(staged["pages"][1]["slug"],before["pages"][1]["slug"]);
        assert_eq!(staged["title"],before["title"]);
        let rejected=r#"[{"tool":"set_text","target":"about:title","value":"About Me"},{"tool":"set_text","target":"page:about:title","value":"No"}]"#;
        assert!(super::super::run(r,"tools_preview",rejected).unwrap_err().contains("page:about:title"));
        let invalid=r#"[{"tool":"set_text","target":"about:title","value":""}]"#;
        assert!(super::super::run(r,"tools_preview",invalid).is_err());
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        let repaired=r#"[{"tool":"set_text","target":"about:title","value":"About Me"},{"tool":"set_text","target":"about:intro","value":"New introduction"}]"#;
        let final_preview=super::super::run(r,"tools_preview",repaired).unwrap()["plan"].clone();
        assert_eq!(final_preview["pages"][1]["intro"],"New introduction");
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        super::super::run(r,"tools_commit",repaired).unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],final_preview);
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn page_tools_stage_fill_and_commit_one_undo(){
        let root=root();
        let r=root.to_str().unwrap();
        let before=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        let tools=r#"[{"tool":"add_page","name":"Blog"},{"tool":"set_text","target":"blog:heading","value":"Ideas and notes"},{"tool":"set_text","target":"blog:intro","value":"Updates from the open web."},{"tool":"add_section","page":"blog"},{"tool":"set_text","target":"blog:section:0:title","value":"First post"},{"tool":"set_text","target":"blog:section:0:text","value":"Start writing."}]"#;
        let staged=super::super::run(r,"tools_preview",tools).unwrap();
        assert_eq!(staged["plan"]["pages"][2]["slug"],"blog");
        assert_eq!(staged["plan"]["pages"][2]["sections"][0]["title"],"First post");
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        assert!(!root.join("site/pages/blog.html").exists());
        super::super::run(r,"tools_commit",tools).unwrap();
        for file in ["index.html","pages/about.html","pages/blog.html"]{
            let html=fs::read_to_string(root.join("site").join(file)).unwrap();
            assert!(html.contains("/pages/blog.html"));
        }
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        assert!(!root.join("site/pages/blog.html").exists());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn publish_migrates_existing_drafts_and_signs_external_palette_css(){
        let root=root();
        let r=root.to_str().unwrap();
        super::super::run(r,"tools_commit",r##"[{"tool":"set_palette","scope":"site","background":"#000000","card":"#252525","secondary":"#cccccc"},{"tool":"set_palette","scope":"page:about","background":"#ffe066"}]"##).unwrap();
        let before=super::super::run(r,"plan","{}").unwrap();
        let history=fs::read(root.join("edit-history.json")).unwrap();
        // Simulate an existing draft produced by the previous inline renderer.
        fs::write(root.join("site/index.html"),"<body style=\"--pw-page-background:#000000\">Old render</body>").unwrap();
        fs::remove_file(root.join("site/pages/home.css")).unwrap();
        super::super::run(r,"publish","{}").unwrap();
        let home=fs::read_to_string(root.join("site/index.html")).unwrap();
        let home_css=fs::read_to_string(root.join("site/pages/home.css")).unwrap();
        let about_css=fs::read_to_string(root.join("site/pages/about.css")).unwrap();
        assert!(!home.contains(" style="));
        assert!(home.contains("href=\"/pages/home.css\""));
        assert!(home_css.contains("--pw-page-background:#000000"));
        assert!(home_css.contains("--pw-page-color:#ffffff"));
        assert!(home_css.contains("--soft-ink:#000000"));
        assert!(about_css.contains("--pw-page-background:#ffe066"));
        // Publishing is not an edit: the plan and its history are as they were (the site is online now).
        let mut after=super::super::run(r,"plan","{}").unwrap();
        assert_eq!(after["online"],true);after["online"]=json!(false);
        assert_eq!(after,before);
        assert_eq!(fs::read(root.join("edit-history.json")).unwrap(),history);
        let manifest:Value=serde_json::from_slice(&fs::read(root.join("live/manifest.json")).unwrap()).unwrap();
        use sha2::Digest;
        let hash=hex::encode(sha2::Sha256::digest(home_css.as_bytes()));
        assert_eq!(manifest["payload"]["files"]["pages/home.css"],hash);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn numeric_radius_shorthand_is_canonical_and_new_themes_preserve_overrides(){
        let root=root();let r=root.to_str().unwrap();
        super::super::run(r,"tools_commit",r##"[{"tool":"set_design","scope":"site","token":"card.radius","value":"none"},{"tool":"set_design","scope":"site","token":"button.radius","value":"0px"},{"tool":"set_design","scope":"site","token":"media.radius","value":"0"},{"tool":"set_palette","scope":"site","background":"#000000"},{"tool":"set_theme","theme":"mint"}]"##).unwrap();
        let plan=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(plan["design"]["styles"]["card.radius"],0);
        assert_eq!(plan["design"]["styles"]["button.radius"],0.0);
        assert_eq!(plan["design"]["styles"]["page.background"],"#000000");
        assert_eq!(plan["theme"],"mint");
        let css=fs::read_to_string(root.join("site/pages/home.css")).unwrap();
        assert!(css.contains("--pw-card-radius:0.000px"));
        assert!(super::super::run(r,"tools_commit",r#" [{"tool":"set_design","scope":"site","token":"card.radius","value":"url(https://bad.example)"}] "#).is_err());
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],plan);
        let discover=fs::read_to_string(root.join("site/discover.html")).unwrap();
        assert!(discover.contains("href=\"/pages/home.css\""));
        assert!(discover.contains("aria-current=\"page\">Explore"));
        let stylesheet=fs::read_to_string(root.join("site/style.css")).unwrap();
        assert!(stylesheet.contains(".work{padding-block:40px 90px}"));
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn invalid_tool_rolls_back_and_scoped_styles_follow_section(){
        let root=root();
        let r=root.to_str().unwrap();
        let invalid=r#"[{"tool":"add_page","name":"Blog"},{"tool":"set_design","scope":"page:blog","token":"card.background","value":"url(https://bad.example)"}]"#;
        assert!(super::super::run(r,"tools_commit",invalid).is_err());
        let before=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(before["pages"].as_array().unwrap().len(),2);
        let tools=r##"[{"tool":"set_design","scope":"site","token":"heading.size","value":28},{"tool":"set_design","scope":"page:about","token":"page.background","value":"#000000"},{"tool":"add_section","page":"about"},{"tool":"set_design","scope":"section:about:0","token":"card.radius","value":0},{"tool":"add_section","page":"about","index":0}]"##;
        super::super::run(r,"tools_commit",tools).unwrap();
        let after=super::super::run(r,"plan","{}").unwrap()["plan"].clone();
        assert_eq!(after["pages"][1]["sections"][1]["styles"]["card.radius"],0);
        let home=fs::read_to_string(root.join("site/index.html")).unwrap();
        let about=fs::read_to_string(root.join("site/pages/about.html")).unwrap();
        let home_css=fs::read_to_string(root.join("site/pages/home.css")).unwrap();
        let about_css=fs::read_to_string(root.join("site/pages/about.css")).unwrap();
        assert!(home.contains("href=\"/pages/home.css\""));
        assert!(about.contains("href=\"/pages/about.css\""));
        assert!(!home.contains(" style=")&&!about.contains(" style="));
        assert!(home_css.contains("--pw-heading-size:28.000px"));
        assert!(!home_css.contains("--pw-page-background:#000000"));
        assert!(about_css.contains("--pw-page-background:#000000"));
        assert!(about_css.contains(".feature[data-pw-section=\"1\"]{--pw-card-radius:0.000px}"));
        assert!(about.contains("data-pw-section=\"1\" data-pw-style=\"card-radius\""));
        assert!(super::super::run(r,"tools_commit",r#"[{"tool":"set_design","scope":"section:about:0","token":"nav.position","value":"sticky"}]"#).is_err());
        super::super::run(r,"undo","{}").unwrap();
        assert_eq!(super::super::run(r,"plan","{}").unwrap()["plan"],before);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn entries_of_a_list_change_as_a_whole_and_a_new_list_comes_with_its_entries(){
        let root=std::env::temp_dir().join(format!("pocketweb-rows-{}",std::process::id()));let r=root.to_str().unwrap();
        super::super::run(r,"save",r#"{"schema":"pocketweb.site.v2","title":"Pub","tagline":"","pages":[{"slug":"home","title":"Home","heading":"Pub","intro":"Beer.","sections":[{"title":"Prices","text":"All with bread.","kind":"prices","rows":[["Soup","","6 €"]]}]}]}"#).unwrap();
        let calls=r#"[{"tool":"set_rows","page":"home","index":0,"rows":[["Soup","","7 €"],["Beer","","4 €"]]},{"tool":"add_section","page":"home","kind":"quotes","rows":[["Arr, fine soup.","A pirate"]]}]"#;
        let plan=super::super::run(r,"tools_commit",calls).unwrap()["plan"].clone();
        let sections=&plan["pages"][0]["sections"];
        assert_eq!(sections[0]["rows"],json!([["Soup","","7 €"],["Beer","","4 €"]]));
        assert_eq!((&sections[0]["text"],&sections[1]["kind"],&sections[1]["text"]),(&json!("All with bread."),&json!("quotes"),&json!("")));
        assert!(!sections[1]["title"].as_str().unwrap().is_empty());
        for bad in [r#"[{"tool":"add_section","page":"home","kind":"quotes"}]"#,r#"[{"tool":"set_rows","page":"home","index":0,"rows":[["","",""]]}]"#,r#"[{"tool":"add_section","page":"home","kind":"text","rows":[["a"]]}]"#]{
            assert!(super::super::run(r,"tools_preview",bad).is_err(),"{bad}");
        }
        std::fs::remove_dir_all(root).unwrap();
    }
}

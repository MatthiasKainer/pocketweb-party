//! Shared site template catalog. The model writes copy, not layout code.
use serde_json::{json,Value};
use std::sync::OnceLock;
pub fn catalog()->&'static Value{
    static DATA:OnceLock<Value>=OnceLock::new();
    DATA.get_or_init(||serde_json::from_str(include_str!("site-presets.json")).expect("bundled site presets"))
}
fn items(key:&str)->&'static Vec<Value>{catalog()[key].as_array().expect("preset list")}
fn find(key:&str,id:&str)->Option<&'static Value>{items(key).iter().find(|r|r["id"].as_str()==Some(id))}
pub fn palette(id:&str)->Option<(&'static str,&'static str,&'static str,&'static str,&'static str)>{
    let t=find("themes",id)?;
    Some((t["bg"].as_str()?,t["ink"].as_str()?,t["accent"].as_str()?,t["soft"].as_str()?,t["card"].as_str()?))
}
/// A palette of the retro looks; the automatic choices for an ordinary site never take one.
pub fn retro(id:&str)->bool{find("themes",id).is_some_and(|t|t["retro"]==true)}
pub fn valid_layout(id:&str)->bool{matches!(id,"grid"|"stack")||find("layouts",id).is_some()}
fn automatic_choice<'a>(choices:&[&'a Value],previous:&str,seed:u64)->&'a Value{
    // Do not immediately repeat the last automatic appearance. Explicit
    // selections are resolved before this function and are never changed.
    let distinct:Vec<&Value>=choices.iter().copied().filter(|v|v["id"].as_str()!=Some(previous)).collect();
    let pool=if distinct.is_empty(){choices}else{distinct.as_slice()};
    pool[(seed%pool.len() as u64) as usize]
}
pub fn starter(input:&str)->Result<Value,String>{
    let request:Value=serde_json::from_str(input).map_err(|e|e.to_string())?;
    let prompt=request["prompt"].as_str().unwrap_or("").trim();
    let lower=prompt.to_lowercase();
    let seed=request["seed"].as_u64().unwrap_or_else(||lower.bytes().fold(0u64,|h,b|h.wrapping_mul(31).wrapping_add(b as u64)));
    let selected=request["archetype"].as_str().unwrap_or("");
    let archetype=if !selected.is_empty(){
        find("archetypes",selected).ok_or("Unknown template category")?
    }else{
        items("archetypes").iter().filter(|a|a["id"]!="personal").filter_map(|a|{
            let score=a["keywords"].as_array()?.iter().filter_map(Value::as_str)
                .filter(|k|lower.contains(*k)).map(|k|k.len()).max().unwrap_or(0);
            if score>0{Some((score,a))}else{None}
        }).max_by_key(|(score,_)|*score).map(|(_,a)|a).unwrap_or_else(||find("archetypes","personal").unwrap())
    };
    let selected_layout=request["layout"].as_str().unwrap_or("");
    let layout=if !selected_layout.is_empty(){find("layouts",selected_layout).ok_or("Unknown layout")?}
        else {items("layouts").iter().find(|l|lower.contains(&format!("{} layout",l["id"].as_str().unwrap_or(""))))
        .unwrap_or_else(||automatic_choice(&items("layouts").iter().collect::<Vec<_>>(),request["previous_layout"].as_str().unwrap_or(""),seed))};
    let selected_theme=request["theme"].as_str().unwrap_or("");
    let theme=if !selected_theme.is_empty(){find("themes",selected_theme).ok_or("Unknown color theme")?}
        else if let Some(t)=items("themes").iter().find(|t|lower.contains(&format!("{} theme",t["id"].as_str().unwrap_or("")))){t}
        else if lower.contains("dark theme")||lower.contains("black background")||lower.contains("black and gray"){find("themes","graphite").unwrap()}
        else{
            let choices=archetype["themes"].as_array().ok_or("Missing theme choices")?;
            let choices:Vec<&Value>=choices.iter().filter_map(|v|v.as_str().and_then(|id|find("themes",id))).collect();
            automatic_choice(&choices,request["previous_theme"].as_str().unwrap_or(""),seed/items("layouts").len() as u64)
        };
    let id=archetype["id"].as_str().unwrap_or("personal");
    let title=request["title"].as_str().filter(|s|!s.trim().is_empty()).unwrap_or(archetype["label"].as_str().unwrap_or("My website"));
    let title=super::clip_chars(title,90,"My website");
    let home_sections:Vec<Value>=archetype["home"].as_array().ok_or("Missing home slots")?.iter().map(|s|{
        let name=s["title"].as_str().unwrap_or("Overview");
        json!({"title":name,"kind":s["kind"],"text":format!("Explore {}.",name.to_lowercase())})
    }).collect();
    let mut pages=vec![json!({"slug":"home","title":"Home","heading":title,"intro":"Explore this independent website.","sections":home_sections})];
    for p in archetype["pages"].as_array().unwrap(){
        let name=p["title"].as_str().unwrap_or("Page");
        let mut sections=Vec::new();
        for s in p["sections"].as_array().unwrap(){
            let heading=s["title"].as_str().unwrap_or("Details");
            let kind=s["kind"].as_str().unwrap_or("text");
            let text=if kind=="collection"{"Browse entries here.".to_string()}else{format!("Add details about {}.",heading.to_lowercase())};
            sections.push(json!({"title":heading,"kind":kind,"text":text}));
        }
        pages.push(json!({"slug":super::slugify_page(name),"title":name,"heading":p["heading"],"intro":format!("Explore {}.",name.to_lowercase()),"sections":sections}));
    }
    let mut design=json!({"layout":layout["id"],"font":layout["font"],"spacing":layout["spacing"],"radius":layout["radius"]});
    // An explicitly requested exact color takes priority over a named theme.
    if lower.contains("black background"){design["background"]=json!("#000000");design["foreground"]=json!("#ffffff");}
    let mut plan=json!({
        "schema":super::SCHEMA,"title":title,"tagline":"Welcome to my website","theme":theme["id"],"design":design,"pages":pages
    });
    // A style chosen by hand on the first screen; "none" is the plain, modern site.
    if let Some(world)=request["world"].as_str().filter(|w|!w.is_empty()&&*w!="none"){
        plan=super::retro::dress(&json!({"plan":plan,"look":{"world":world,"seed":seed}}).to_string())?["plan"].take();
    }
    Ok(json!({"ok":true,"template":format!("{}:{}",id,layout["id"].as_str().unwrap_or("")),"layout_description":layout["description"],"plan":plan}))
}
// Fill a trusted starter one page at a time. Model responses are optional
// copy fields, never a SitePlan or a source of navigation/section identities.
fn copy_text(target:&mut String, candidates:&[Option<&Value>],limit:usize)->bool{
    for value in candidates.iter().flatten(){
        if let Some(raw)=value.as_str(){
            let clean:String=raw.chars().filter(|c|*c!='\0').collect();
            if clean.trim().is_empty(){continue;}
            let text=super::clip_chars(&clean,limit,target);
            if text!=*target{*target=text;return true;}
            return false;
        }
    }
    false
}
fn copy_color(value:&Value)->Option<String>{
    let s=value.as_str()?.trim();
    if s.len()==7&&s.starts_with('#')&&s.as_bytes()[1..].iter().all(|c|c.is_ascii_hexdigit()){
        Some(s.to_ascii_lowercase())
    }else{None}
}
pub fn fill(input:&str)->Result<Value,String>{
    if input.len()>100_000{return Err("Starter copy is too large.".into());}
    let request:Value=serde_json::from_str(input).map_err(|e|e.to_string())?;
    let mut plan:super::SitePlan=serde_json::from_value(request["plan"].clone()).map_err(|e|format!("Invalid starter: {e}"))?;
    super::validate(&plan)?;
    let slug=request["page"].as_str().ok_or("Missing starter page")?;
    let copy=&request["copy"];
    let home=slug=="home";
    // A small model may still emit a nested page object or an older full-plan
    // envelope. Extract only that page's text; ignore all structural fields.
    let nested=copy.get("page").filter(|p|p.is_object()).or_else(||{
        copy["pages"].as_array()?.iter().find(|p|p["slug"].as_str()==Some(slug))
    });
    let field=|key:&str|nested.and_then(|p|p.get(key)).or_else(||copy.get(key));
    let mut written=0usize;
    let mut missing=Vec::<String>::new();
    if home{
        written+=copy_text(&mut plan.title,&[copy.get("site_title"),copy.get("site_name"),copy.get("title")],90) as usize;
        written+=copy_text(&mut plan.tagline,&[copy.get("tagline")],240) as usize;
        // Apply only bounded appearance fields. Existing explicit starter
        // colors win over model suggestions; layout and theme are immutable.
        // A retro world has its own colours and frames: a stray colour in the copy would wash them out.
        let plain=!super::retro::has_world(&plan.design.styles);
        let design=copy.get("design").filter(|v|v.is_object()&&plain);
        let color=|k:&str|plain.then(||copy_color(&copy[k])).flatten().or_else(||design.and_then(|d|d.get(k)).and_then(copy_color));
        // Already staged explicit colors are also preserved during retries.
        let existing=|key:&str|plan.design.styles.get(key).and_then(copy_color);
        let bg=existing("page.background").or_else(||plan.design.background.clone()).or_else(||color("background"));
        let fg=existing("page.color").or_else(||plan.design.foreground.clone()).or_else(||color("foreground"));
        let accent=existing("accent.color").or_else(||plan.design.accent.clone()).or_else(||color("accent"));
        let card=existing("card.background").or_else(||plan.design.card.clone()).or_else(||color("card"));
        let soft=existing("secondary.background").or_else(||plan.design.soft.clone()).or_else(||color("soft")).or_else(||color("secondary"));
        if let Some(bg)=bg{
            let ink=fg.map(|v|super::readable_ink(&v,&bg));
            super::edit_tools::palette(&mut plan.design.styles,"site",bg,ink,accent,card,soft)?;
        }else{
            for (key,value) in [("page.color",fg),("accent.color",accent),("card.background",card),("secondary.background",soft)]{
                if let Some(v)=value{super::design::set(&mut plan.design.styles,"site",key.into(),json!(v))?;}
            }
        }
        let enum_value=|key:&str,allowed:&[&str]|{
            let value=field(key).and_then(Value::as_str).or_else(||design.and_then(|d|d[key].as_str()))?;
            (plain&&allowed.contains(&value)).then(||value.to_owned())
        };
        if let Some(v)=enum_value("font",&["serif","sans","mono"]){plan.design.font=Some(v);}
        if let Some(v)=enum_value("radius",&["sharp","soft","round"]){plan.design.radius=Some(v);}
        if let Some(v)=enum_value("spacing",&["compact","normal","airy"]){plan.design.spacing=Some(v);}
        if let Some(v)=enum_value("motion",&["none","gentle","playful"]){plan.design.motion=Some(v);}
    }
    let page=plan.pages.iter_mut().find(|p|p.slug==slug).ok_or("Unknown starter page")?;
    written+=copy_text(&mut page.title,&[copy.get("nav_title"),nested.and_then(|p|p.get("title"))],70) as usize;
    written+=copy_text(&mut page.heading,&[field("heading")],110) as usize;
    if copy_text(&mut page.intro,&[field("intro"),field("introduction")],480){written+=1;}else{missing.push("intro".into());}
    let sections=field("sections").and_then(Value::as_array);
    for (i,s) in page.sections.iter_mut().enumerate(){
        // Running text is all there is to it; the other toys take a heading, and need no words under it.
        if s.kind=="ticker"{continue;}
        let n=i+1;
        let old=sections.and_then(|items|items.get(i));
        let title=format!("s{n}_title");
        let body=format!("s{n}_text");
        written+=copy_text(&mut s.title,&[copy.get(title.as_str()),old.and_then(|p|p.get("title")),old.and_then(|p|p.get("heading"))],100) as usize;
        if copy_text(&mut s.text,&[copy.get(body.as_str()),old.and_then(|p|p.get("text")),old.and_then(|p|p.get("body"))],950){
            written+=1;
        }else if !super::retro::is_toy(&s.kind){missing.push(body);}
    }
    super::validate(&plan)?;
    Ok(json!({"ok":true,"plan":super::plan_to_json(&plan),"written":written,"missing":missing}))
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]fn all_templates_and_palettes_are_valid(){
        assert_eq!(items("archetypes").len()*items("layouts").len(),300);
        assert_eq!(items("themes").iter().filter(|t|t["retro"]!=true).count(),24);
        for t in items("themes"){
            let (bg,ink,accent,_,_)=palette(t["id"].as_str().unwrap()).unwrap();
            assert_eq!(crate::readable_ink(ink,bg),ink,"{t}");
            assert_eq!(crate::readable_ink(accent,bg),accent,"{t}");
        }
        let mut ids=std::collections::HashSet::new();
        for a in items("archetypes"){for l in items("layouts"){
            let s=starter(&json!({"archetype":a["id"],"layout":l["id"],"theme":"graphite"}).to_string()).unwrap();
            assert!(ids.insert(s["template"].as_str().unwrap().to_string()));
            let plan:crate::SitePlan=serde_json::from_value(s["plan"].clone()).unwrap();
            crate::validate(&plan).unwrap();
            let html=crate::render(&plan,&plan.pages[0]);
            assert!(html.contains("href=\"/pages/home.css\""));
            let layout=l["id"].as_str().unwrap();
            assert!(html.contains(&format!("data-layout=\"{layout}\"")));
            assert!(include_str!("layout-published.css").contains(&format!("[data-layout={layout}]")));
            assert_eq!(plan.pages[0].sections.len(),2);
            assert_eq!(html.contains("class=\"art\""),matches!(layout,"showcase"|"magazine"|"scrapbook"));
            assert!(!html.contains("INDEPENDENT WEB / 001"));
            assert!(!html.contains("A little more about this place"));
        }}
        assert_eq!(ids.len(),300);
    }
    #[test]fn incomplete_model_copy_preserves_every_required_title_and_collection(){
        let s=starter(r#"{"prompt":"A personal blog","layout":"editorial","theme":"mint","seed":1}"#).unwrap();
        let base=s["plan"].clone();
        let output=fill(&json!({"plan":base,"page":"home","copy":{
            "heading":"A place to think","intro":"Writing about an independent web.",
            "sections":[{"text":"An independent site starts with a single page."}],
            "theme":"night","layout":"poster","pages":[{"slug":"evil"}]
        }}).to_string()).unwrap();
        let p=&output["plan"];
        assert_eq!(p["title"],base["title"]);
        assert_eq!(p["pages"][0]["title"],"Home");
        assert_eq!(p["pages"][0]["sections"][0]["title"],"What I write about");
        assert_eq!(p["pages"][0]["heading"],"A place to think");
        assert_eq!(p["pages"][0]["sections"][0]["text"],"An independent site starts with a single page.");
        assert_eq!(p["pages"].as_array().unwrap().len(),3);
        assert_eq!(p["theme"],"mint");
        assert_eq!(p["design"]["layout"],"editorial");
        assert_eq!(p["pages"][1]["sections"][0]["kind"],"collection");
        assert_eq!(output["missing"],json!(["s2_text"]));
        let partial=fill(&json!({"plan":p,"page":"blog","copy":{"intro":"New writing on the web.","s1_text":42,"s1_title":null}}).to_string()).unwrap();
        assert_eq!(partial["missing"],json!(["s1_text"]));
        assert_eq!(partial["plan"]["pages"][1]["sections"][0]["title"],"Posts");
        let retry=fill(&json!({"plan":partial["plan"],"page":"blog","copy":{"s1_text":"Read the latest essays here."}}).to_string()).unwrap();
        assert_eq!(retry["plan"]["pages"][1]["intro"],"New writing on the web.");
        assert_eq!(retry["plan"]["pages"][1]["sections"][0]["text"],"Read the latest essays here.");
        assert_eq!(retry["plan"]["pages"][1]["sections"][0]["kind"],"collection");
    }
    #[test]fn staged_creation_is_read_only_until_one_validated_save(){
        let root=std::env::temp_dir().join(format!("pocketweb-starter-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let r=root.to_str().unwrap();
        let starter=crate::run(r,"starter",r#"{"prompt":"Portfolio","theme":"mint","layout":"catalog","seed":1}"#).unwrap();
        let staged=crate::run(r,"starter_fill",&json!({"plan":starter["plan"],"page":"home","copy":{
            "site_title":"Independent work","intro":"A small portfolio.",
            "background":"#000000","foreground":"#101010","s1_text":"Explore selected projects."
        }}).to_string()).unwrap();
        assert_eq!(staged["plan"]["title"],"Independent work");
        assert_eq!(staged["plan"]["design"]["styles"]["page.background"],"#000000");
        assert_eq!(staged["plan"]["design"]["styles"]["page.color"],"#ffffff");
        assert_eq!(staged["plan"]["theme"],"mint");
        assert_eq!(staged["plan"]["design"]["layout"],"catalog");
        assert_eq!(crate::run(r,"plan","{}").unwrap()["exists"],false);
        assert!(!root.join("site/index.html").exists());
        // Even a completely absent or invalid copy result is a valid draft.
        let fallback=crate::run(r,"starter_fill",&json!({"plan":staged["plan"],"page":"about","copy":null}).to_string()).unwrap();
        assert!(fallback["missing"].as_array().unwrap().len()>0);
        crate::run(r,"save",&fallback["plan"].to_string()).unwrap();
        let saved=crate::run(r,"plan","{}").unwrap();
        assert_eq!(saved["plan"]["title"],"Independent work");
        // The first save is where the site starts: Undo does not go back to no site at all.
        assert_eq!(saved["can_undo"],false);
        assert!(crate::run(r,"undo","{}").is_err());
        assert_eq!(crate::run(r,"plan","{}").unwrap()["exists"],true);
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]fn automatic_choices_vary_and_avoid_previous_without_overriding_explicit_choices(){
        let mut layouts=std::collections::HashSet::new();
        let mut themes=std::collections::HashSet::new();
        for seed in 0..100{
            let s=starter(&json!({"prompt":"A personal blog","seed":seed,"previous_layout":"editorial","previous_theme":"sage"}).to_string()).unwrap();
            let p=&s["plan"];
            assert_ne!(p["design"]["layout"],"editorial");
            assert_ne!(p["theme"],"sage");
            layouts.insert(p["design"]["layout"].as_str().unwrap().to_owned());
            themes.insert(p["theme"].as_str().unwrap().to_owned());
        }
        assert_eq!(layouts.len(),9);
        assert!(themes.len()>=4);
        let s=starter(r#"{"prompt":"A blog","layout":"editorial","theme":"sage","previous_layout":"editorial","previous_theme":"sage"}"#).unwrap();
        assert_eq!(s["plan"]["design"]["layout"],"editorial");
        assert_eq!(s["plan"]["theme"],"sage");
        let s=starter(r#"{"prompt":"A blog with a terminal layout and mint theme","previous_layout":"terminal","previous_theme":"mint"}"#).unwrap();
        assert_eq!(s["plan"]["design"]["layout"],"terminal");
        assert_eq!(s["plan"]["theme"],"mint");
        let p=starter(r#"{"archetype":"restaurant","layout":"catalog","theme":"warm"}"#).unwrap();
        assert_eq!(p["plan"]["pages"][0]["sections"][0]["title"],"From the kitchen");
    }
    #[test]fn automatic_selection_and_explicit_theme(){
        let s=starter(r#"{"prompt":"A photography portfolio","layout":"showcase","theme":"mint","seed":1}"#).unwrap();
        assert_eq!(s["template"],"photography:showcase");
        assert_eq!(s["plan"]["theme"],"mint");
        let s=starter(r#"{"prompt":"A personal blog","seed":1}"#).unwrap();
        assert_eq!(s["plan"]["pages"][1]["sections"][0]["kind"],"collection");
    }
}

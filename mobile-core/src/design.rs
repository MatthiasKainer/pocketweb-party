//! Shared, typed design registry. No user or model supplied CSS is executed.
use serde::Deserialize;
use serde_json::Value;
use std::{collections::BTreeMap,sync::OnceLock};
pub type Styles=BTreeMap<String,Value>;
#[derive(Deserialize)]
struct Rule{key:String,#[serde(rename="type")]kind:String,scopes:Vec<String>,#[serde(default)] values:BTreeMap<String,String>}
fn rules()->&'static Vec<Rule>{
    static RULES:OnceLock<Vec<Rule>>=OnceLock::new();
    RULES.get_or_init(||serde_json::from_str(include_str!("design-registry.json")).expect("bundled design registry"))
}
pub fn registry()->Value{serde_json::from_str(include_str!("design-registry.json")).expect("bundled design registry")}
/// The values an enum token takes, as the registry lists them.
pub fn allowed(key:&str)->Vec<&'static str>{
    rules().iter().find(|r|r.key==key).and_then(|r|r.kind.strip_prefix("enum:")).map(|v|v.split(',').collect()).unwrap_or_default()
}
pub fn name(key:&str)->String{key.replace('.',"-").replace('_',"-")}
fn css_value(rule:&Rule,value:&Value)->Result<String,String>{
    let error=||format!("Invalid value for {} (expected {})",rule.key,rule.kind);
    let kind=rule.kind.as_str();
    if kind=="color"{
        let v=value.as_str().ok_or_else(error)?;
        if v.len()!=7||!v.starts_with('#')||!v[1..].bytes().all(|c|c.is_ascii_hexdigit()){return Err(error())}
        return Ok(v.to_ascii_lowercase())
    }
    if kind=="weight"{
        let n=value.as_u64().ok_or_else(error)?;
        if !(100..=900).contains(&n)||n%100!=0{return Err(error())}
        return Ok(n.to_string())
    }
    if kind=="columns"{
        let n=value.as_u64().ok_or_else(error)?;
        if !(1..=4).contains(&n){return Err(error())}
        return Ok(format!("repeat({n},minmax(0,1fr))"))
    }
    if let Some(allowed)=kind.strip_prefix("enum:"){
        let v=value.as_str().ok_or_else(error)?;
        if !allowed.split(',').any(|x|x==v){return Err(error())}
        if let Some(css)=rule.values.get(v){return Ok(css.clone())}
        return Ok(match (rule.key.as_str(),v){
            ("heading.font"|"text.font","serif")=>"Georgia,serif",
            ("heading.font"|"text.font","sans")=>"system-ui,sans-serif",
            ("heading.font"|"text.font","mono")=>"ui-monospace,monospace",
            ("nav.align","left")=>"flex-start",
            ("nav.align","right")=>"flex-end",
            ("card.shadow","soft")=>"0 3px 12px rgba(0,0,0,.12)",
            ("card.shadow","strong")=>"0 8px 24px rgba(0,0,0,.25)",
            ("motion.type","fade")=>"pw-token-fade",
            ("motion.type","rise")=>"pw-token-rise",
            ("motion.type","pop")=>"pw-token-pop",
            (_,v)=>v,
        }.to_string())
    }
    let parts:Vec<&str>=kind.split(':').collect();
    if let [unit,min,max]=parts.as_slice(){
        let n=value.as_f64().ok_or_else(error)?;
        let lo=min.parse::<f64>().map_err(|_|error())?;
        let hi=max.parse::<f64>().map_err(|_|error())?;
        if !n.is_finite()||n<lo||n>hi{return Err(error())}
        return Ok(format!("{n:.3}{}",if *unit=="number"{""}else{*unit}))
    }
    Err(error())
}
pub fn validate(styles:&Styles,scope:&str)->Result<(),String>{
    if styles.len()>rules().len(){return Err("Too many design tokens".into())}
    for (key,value) in styles{
        let r=rules().iter().find(|r|r.key==*key).ok_or_else(||format!("Unknown design token: {key}"))?;
        if !r.scopes.iter().any(|s|s==scope){return Err(format!("Token {key} cannot be set on {scope}"))}
        css_value(r,value)?;
    }
    Ok(())
}
pub fn set(styles:&mut Styles,scope:&str,key:String,value:Value)->Result<(),String>{
    let r=rules().iter().find(|r|r.key==key).ok_or_else(||format!("Unknown design token: {key}"))?;
    if !r.scopes.iter().any(|s|s==scope){return Err(format!("Token {key} cannot be set on {scope}"))}
    if value.is_null(){styles.remove(&key);return Ok(())}
    // Normalize safe numeric shorthand from small models, then validate the
    // canonical typed value. Never pass arbitrary CSS through this boundary.
    let mut value=value;
    if let Some(raw)=value.as_str(){
        let text=raw.trim().to_ascii_lowercase();
        if key.ends_with(".radius")&&matches!(text.as_str(),"none"|"sharp"|"square"|"no rounding"|"no rounded corners"){
            value=serde_json::json!(0);
        }else if let Some(unit)=r.kind.split(':').next().filter(|_|r.kind.matches(':').count()==2){
            let number=if unit=="number"{text.as_str()}else{text.strip_suffix(unit).unwrap_or(&text)};
            if let Ok(n)=number.trim().parse::<f64>(){
                if n.is_finite(){value=serde_json::json!(n);}
            }
        }else if matches!(r.kind.as_str(),"weight"|"columns"){
            if let Ok(n)=text.parse::<u64>(){value=serde_json::json!(n);}
        }
    }
    css_value(r,&value)?;
    styles.insert(key,value);
    Ok(())
}
pub fn merged(parent:&Styles,child:&Styles)->Styles{
    let mut out=parent.clone();out.extend(child.clone());out
}
// Only fixed token identifiers appear in the HTML. All validated CSS values
// are written to a linked stylesheet, so strict CSP and old relays work.
fn css_values(styles:&Styles)->Vec<(String,String)>{
    styles.iter().filter_map(|(key,value)|{
        let rule=rules().iter().find(|r|r.key==*key)?;
        css_value(rule,value).ok().map(|v|(name(key),v))
    }).collect()
}
pub fn attributes(styles:&Styles)->String{
    let names=css_values(styles).into_iter().map(|(n,_)|n).collect::<Vec<_>>();
    if names.is_empty(){String::new()}else{format!(" data-pw-style=\"{}\"",names.join(" "))}
}
// Selector is supplied only by the renderer (body or a numeric section ID).
pub fn stylesheet_rule(selector:&str,styles:&Styles)->String{
    let vars=css_values(styles).into_iter().map(|(n,v)|format!("--pw-{n}:{v}")).collect::<Vec<_>>();
    if vars.is_empty(){String::new()}else{format!("{selector}{{{}}}\n",vars.join(";"))}
}
pub fn css()->&'static str{include_str!("design-published.css")}

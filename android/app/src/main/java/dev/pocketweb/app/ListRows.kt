package dev.pocketweb.app

import org.json.JSONArray
import org.json.JSONObject

/**
 * The entries of a list block (quotes, prices, opening hours ...) as a model sees and changes them: numbered, so that it only says
 * what is different and every other entry stays as it is. The engine gets the whole list and checks it.
 */
internal object ListRows{
 private val days=listOf("Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday")
 private val columns=mapOf(
  "quotes" to listOf("quote","who"),
  "questions" to listOf("question","answer"),
  "prices" to listOf("item","note","price"),
  "hours" to listOf("open","close","open_again","close_again"),
  "dates" to listOf("date","time","title","place","link"),
  "links" to listOf("name","address"),
  "numbers" to listOf("number","counts"),
  "timeline" to listOf("period","title","note"),
  "timetable" to listOf("day","start","end","what"),
  "buttons" to listOf("type","value","label"),
  "callback" to listOf("kind","name","date_question"),
  "ticker" to listOf("text"),
  "badges" to listOf("text"))
 private val forms=mapOf("hours" to "times HH:MM, or the word closed","dates" to "date YYYY-MM-DD, time HH:MM","links" to "address https://",
  "timetable" to "day in English, times HH:MM","buttons" to "type call, whatsapp, email or find")
 fun isList(kind:String)=kind in columns
 fun fields(kind:String):String=columns.getValue(kind).joinToString(", ")+(forms[kind]?.let{"; "+it}?:"")
 /** One entry of this kind with every field named. */
 fun sample(kind:String):String=columns.getValue(kind).joinToString(",","{","}"){"\""+it+"\":\"...\""}
 /** What a new block of entries can be. A contact form and the toys have their own ways in. */
 fun kinds():String=(columns.keys-setOf("callback","ticker","badges")).joinToString(", "){it+" ("+fields(it)+")"}

 private fun cells(row:JSONArray?):List<String> = (0 until (row?.length()?:0)).map{if(row!!.isNull(it))"" else row.get(it).toString()}
 private fun rows(section:JSONObject):List<List<String>>{
  val all=section.optJSONArray("rows")
  return (0 until (all?.length()?:0)).map{cells(all!!.optJSONArray(it))}
 }
 fun view(section:JSONObject):JSONObject{
  val kind=section.optString("kind");val names=columns.getValue(kind)
  val out=JSONObject()
  rows(section).forEachIndexed{i,row->
   val entry=JSONObject()
   for((n,name) in names.withIndex())row.getOrElse(n){""}.takeIf{it.isNotEmpty()}?.let{entry.put(name,it)}
   out.put(if(kind=="hours")days.getOrElse(i){""+(i+1)} else ""+(i+1),if(kind=="hours"&&entry.length()==0)"closed" else entry)
  }
  return out
 }
 /** One entry as a model writes it, over what it was: fields by name, or in their order, or only its text. */
 private fun entry(kind:String,given:Any?,old:List<String> = emptyList()):List<String>{
  val names=columns.getValue(kind)
  if(kind=="hours"&&(given is JSONObject&&given.length()==0||given is String&&given.trim().equals("closed",true)))return emptyList()
  if(kind=="hours"&&given is JSONObject&&given.length()==1&&given.opt("closed").let{it==true||it is String&&it.trim().lowercase() in setOf("closed","true","yes")})return emptyList()
  if(given is JSONObject){
   for(key in given.keys())require(key in names){"An entry has the fields "+fields(kind)+", not "+key+". add, change and remove stand side by side in the call."}
   return names.mapIndexed{n,name->if(!given.has(name))old.getOrElse(n){""} else if(given.isNull(name))"" else given.get(name).toString()}
  }
  val now=when(given){is JSONArray->cells(given);null,JSONObject.NULL->emptyList();else->listOf(given.toString())}
  require(now.size<=names.size){"An entry has the fields "+fields(kind)+"."}
  return now+old.drop(now.size)
 }
 /** The whole list after the changes in a call. */
 fun apply(section:JSONObject,call:JSONObject):JSONArray{
  val kind=section.optString("kind")
  require(isList(kind)){"This block has no entries. Use set_text for its text."}
  val width=columns.getValue(kind).size
  val hours=kind=="hours"
  val out=rows(section).map{it.toMutableList()}.toMutableList<List<String>?>()
  if(hours)while(out.size<7)out.add(emptyList())
  fun at(name:String):Int{
   val n=if(hours)days.indexOfFirst{it.equals(name.trim(),true)} else (name.trim().toIntOrNull()?:0)-1
   require(n in out.indices){"There is no entry "+name+". Choose from: "+view(section).keys().asSequence().joinToString(", ")+"."}
   return n
  }
  var asked=false
  call.opt("change")?.takeIf{it!=JSONObject.NULL}?.let{change->
   require(change is JSONObject){"change is an object: the number of the entry and its new fields."}
   // In the order of their numbers; the number after the last one is a new entry.
   for(name in change.keys().asSequence().toList().sortedBy{it.trim().toIntOrNull()?:0}){
    if(!hours&&name.trim()==""+(out.size+1))out.add(emptyList())
    val n=at(name)
    // A day with both its times is given in full: a break it had is gone.
    val day=change.get(name)
    out[n]=entry(kind,day,if(hours&&(day !is JSONObject||day.has("open")&&day.has("close")))emptyList() else out[n].orEmpty())
    if(hours)out[n]!!.let{day->require(day.getOrElse(2){""}.isEmpty()||day[2]>day[1]){"open_again is after close, for a break in between. Leave it out for a day without a break; a closed day is \"closed\"."}}
    asked=true
   }
  }
  call.opt("remove")?.takeIf{it!=JSONObject.NULL}?.let{remove->
   val names=if(remove is JSONArray)cells(remove) else listOf(remove.toString())
   for(name in names)out[at(name)]=if(hours)emptyList() else null
   asked=asked||names.isNotEmpty()
  }
  (call.opt("add")?:call.opt("rows"))?.takeIf{it!=JSONObject.NULL}?.let{given->
   val add=if(given is JSONObject)JSONArray().put(given) else given
   require(add is JSONArray){"add is a list of new entries."}
   // A single entry without the outer list.
   val single=width>1&&add.length()>0&&(0 until add.length()).none{add.get(it) is JSONArray||add.get(it) is JSONObject}
   val new=if(single)listOf(entry(kind,add)) else (0 until add.length()).map{entry(kind,add.get(it))}
   require(new.isEmpty()||!hours){"Every day is there already. Use change with the name of the day."}
   for(row in new){
    if(row !in out)out.add(row)
    asked=true
   }
  }
  require(asked){"Give at least one of add, change or remove."}
  val before=rows(section)
  require(out.filterNotNull().map{row->row.dropLastWhile{it.isEmpty()}}!=before.map{row->row.dropLastWhile{it.isEmpty()}}){
   "The entries already say exactly that, nothing is different. Write what they should say afterwards"+(if(hours)", for a closed day \"closed\"." else ".")}
  return JSONArray(out.filterNotNull().map{row->JSONArray(List(width){row.getOrElse(it){""}})})
 }
}

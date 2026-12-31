package dev.pocketweb.app

import java.net.InetAddress
import java.net.ServerSocket

/** The port the app's own screens are served from, on this phone only. */
object ShellPort {
 const val PORT=8788
 private fun bind(port:Int)=ServerSocket(port,8,InetAddress.getByName("127.0.0.1"))
 /** [port], waiting up to [patience] ms for whoever still holds it, else any free one; null when nothing can be opened. */
 fun open(port:Int=PORT,patience:Long=4000):ServerSocket?{
  val end=System.nanoTime()+patience*1_000_000
  while(true){
   try{return bind(port)}catch(_:Exception){}
   if(System.nanoTime()>=end)break
   try{Thread.sleep(60)}catch(_:InterruptedException){return null}
  }
  return try{bind(0)}catch(_:Exception){null}
 }
}

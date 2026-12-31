package dev.pocketweb.app

import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class ShellPortTest {
 private fun taken()=ServerSocket(0,8,InetAddress.getByName("127.0.0.1"))
 @Test fun waitsForAScreenThatIsStillClosing(){
  val old=taken();val port=old.localPort
  thread{Thread.sleep(300);old.close()}
  ShellPort.open(port,3000)!!.use{assertEquals(port,it.localPort)}
 }
 @Test fun anotherAppHoldingThePortDoesNotLeaveTheScreenBlank(){
  taken().use{old->ShellPort.open(old.localPort,150)!!.use{assertNotEquals(old.localPort,it.localPort)}}
 }
}

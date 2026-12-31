package dev.pocketweb.app

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream

class LocalModelTest {
    private val arm=listOf("arm64-v8a")
    private val gib=1L shl 30
    private fun temp(name:String)=File.createTempFile(name,".bin").apply{delete();deleteOnExit()}

    @Test fun onlyPhonesWithEnoughMemoryAndA64BitArmProcessorCanRunIt(){
        assertNull(LocalModel.unsupported(12*gib,arm))
        // A phone sold with 8 GB reports a little less.
        assertNull(LocalModel.unsupported(7*gib+gib/4,arm))
        assertTrue(LocalModel.unsupported(6*gib,arm)!!.contains("8 GB of memory"))
        assertTrue(LocalModel.unsupported(12*gib,emptyList())!!.contains("64-bit"))
        assertTrue(LocalModel.unsupported(12*gib,listOf("x86_64"))!!.contains("64-bit"))
    }
    @Test fun theDownloadNeedsRoomForWhatIsStillMissing(){
        assertNull(LocalModel.noRoom(4*gib,0))
        assertTrue(LocalModel.noRoom(2*gib,0)!!.contains("Not enough free storage"))
        assertNull(LocalModel.noRoom(gib,LocalModel.BYTES-gib/4))
    }
    @Test fun automaticPrefersNanoThenTheOpenModelThenCloudThenTheTemplate(){
        assertEquals("nano",LocalModel.choose("auto",true,true,true))
        assertEquals("open",LocalModel.choose("auto",false,true,true))
        assertEquals("cloud",LocalModel.choose("auto",false,false,true))
        assertEquals("template",LocalModel.choose("auto",false,false,false))
    }
    @Test fun aChosenOpenModelComesFirstAndFallsBackLikeAutomaticUntilItIsDownloaded(){
        assertEquals("open",LocalModel.choose("open",true,true,true))
        assertEquals("nano",LocalModel.choose("open",true,false,true))
        assertEquals("cloud",LocalModel.choose("open",false,false,true))
        assertEquals("template",LocalModel.choose("open",false,false,false))
    }
    @Test fun aChosenCloudModelOrNanoIsNeverReplaced(){
        assertEquals("cloud",LocalModel.choose("claude",true,true,true))
        assertEquals("none",LocalModel.choose("claude",true,true,false))
        assertEquals("nano",LocalModel.choose("nano",true,true,true))
        assertEquals("none",LocalModel.choose("nano",false,true,true))
    }
    @Test fun stateAndPercentForTheUi(){
        assertEquals("none",LocalModel.state(true,false,false))
        assertEquals("download",LocalModel.state(false,false,false))
        assertEquals("downloading",LocalModel.state(false,false,true))
        assertEquals("ready",LocalModel.state(false,true,false))
        assertEquals(0,LocalModel.percent(0))
        assertEquals(50,LocalModel.percent(LocalModel.BYTES/2))
        assertEquals(100,LocalModel.percent(LocalModel.BYTES+5))
    }
    @Test fun aStoppedDownloadCarriesOnWhereItWasAndIsVerified(){
        val data=ByteArray(200_000){(it%251).toByte()}
        val part=temp("model-part")
        val target=temp("model")
        val asked=mutableListOf<Long>()
        fun source(resume:Boolean):(Long)->LocalModel.Source={from->
            asked.add(from)
            val start=if(resume)from.toInt() else 0
            LocalModel.Source(resume&&from>0,ByteArrayInputStream(data,start,data.size-start))
        }
        var seen=0L
        // Stopped after the first block: the part stays.
        assertFalse(LocalModel.fetch(part,source(true),{seen>0}){seen=it})
        assertTrue(part.length() in 1 until data.size.toLong())
        val kept=part.length()
        assertTrue(LocalModel.fetch(part,source(true),{false}){seen=it})
        assertEquals(listOf(0L,kept),asked)
        assertEquals(data.size.toLong(),seen)
        val sha=LocalModel.sha256(part)
        assertEquals(64,sha.length)
        assertTrue(LocalModel.accept(part,target,data.size.toLong(),sha))
        assertArrayEquals(data,target.readBytes())
        assertFalse(part.exists())
        target.delete()
    }
    @Test fun aServerThatIgnoresTheRangeStartsTheFileAgain(){
        val data=ByteArray(100_000){(it%7).toByte()}
        val part=temp("model-part")
        part.writeBytes(ByteArray(70_000){1})
        val whole:(Long)->LocalModel.Source={LocalModel.Source(false,ByteArrayInputStream(data) as InputStream)}
        assertTrue(LocalModel.fetch(part,whole,{false}){})
        assertArrayEquals(data,part.readBytes())
        part.delete()
    }
    @Test fun aDamagedDownloadIsRemoved(){
        val part=temp("model-part")
        val target=temp("model")
        part.writeBytes(ByteArray(10){2})
        assertFalse(LocalModel.accept(part,target,10,"00"))
        assertFalse(part.exists())
        part.writeBytes(ByteArray(9){2})
        assertFalse(LocalModel.accept(part,target,10,LocalModel.sha256(part)))
        assertFalse(target.exists())
    }
    @Test fun theSha256IsTheStandardOne(){
        val file=temp("abc")
        file.writeText("abc")
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",LocalModel.sha256(file))
        file.delete()
    }
}

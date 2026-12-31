package dev.pocketweb.app

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

// Hands the QR poster PNG in the cache folder to the app the person shares it with.
class PosterProvider:ContentProvider(){
 override fun onCreate()=true
 private fun poster()=File(context!!.cacheDir,"poster.png")
 override fun openFile(uri:Uri,mode:String):ParcelFileDescriptor{
  if(!poster().isFile)throw FileNotFoundException()
  return ParcelFileDescriptor.open(poster(),ParcelFileDescriptor.MODE_READ_ONLY)
 }
 override fun query(uri:Uri,projection:Array<out String>?,selection:String?,selectionArgs:Array<out String>?,sortOrder:String?):Cursor{
  val cursor=MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE))
  cursor.addRow(arrayOf<Any>("pocketweb-poster.png",poster().length()))
  return cursor
 }
 override fun getType(uri:Uri)="image/png"
 override fun insert(uri:Uri,values:ContentValues?):Uri?=null
 override fun delete(uri:Uri,selection:String?,selectionArgs:Array<out String>?)=0
 override fun update(uri:Uri,values:ContentValues?,selection:String?,selectionArgs:Array<out String>?)=0
}

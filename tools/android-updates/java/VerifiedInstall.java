package somniel.updates;
import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;

final class VerifiedInstall {
 static final int BUFFER=64*1024;
 static final long MAX=256L*1024*1024;
 static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.ROOT,"%02x",x&255));return s.toString();}
 static String hash(File f) throws Exception{
  MessageDigest d=MessageDigest.getInstance("SHA-256");
  try(InputStream in=new FileInputStream(f)){ byte[] b=new byte[BUFFER];for(int n;(n=in.read(b))!=-1;)d.update(b,0,n); }
  return hex(d.digest());
 }
 static String signer(PackageInfo p) throws Exception{
  if(p==null || p.signingInfo==null || p.signingInfo.getApkContentsSigners().length!=1)throw new SecurityException("Unexpected signing setup");
  return hex(MessageDigest.getInstance("SHA-256").digest(p.signingInfo.getApkContentsSigners()[0].toByteArray()));
 }
 static int minTarget(){
  int sdk=android.os.Build.VERSION.SDK_INT;
  if(sdk>=37)return 35;if(sdk>=36)return 34;if(sdk>=35)return 33;if(sdk>=34)return 31;if(sdk>=33)return 30;return 29;
 }
 static void verify(Context c,File apk,long size,String checksum,long version,String pin) throws Exception {
  if(size<=0 || size>MAX || apk.length()!=size || !checksum.matches("[0-9a-f]{64}") || !hash(apk).equals(checksum))throw new SecurityException("APK length/digest");
  PackageManager pm=c.getPackageManager();
  PackageInfo old=pm.getPackageInfo(c.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
  PackageInfo next=pm.getPackageArchiveInfo(apk.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
  if(next==null || next.applicationInfo==null || !old.packageName.equals(next.packageName) || version!=next.getLongVersionCode() || version<=old.getLongVersionCode() || next.applicationInfo.targetSdkVersion<minTarget())throw new SecurityException("APK package/version/target");
  if(!signer(old).equals(pin) || !signer(next).equals(pin))throw new SecurityException("APK certificate");
  if((next.applicationInfo.flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0 && !Channel.TEST)throw new SecurityException("Debug APK on production channel");
 }
 static void install(Context c,File apk,long size) throws Exception{
  PackageInstaller pi=c.getPackageManager().getPackageInstaller();
  if(!pi.getMySessions().isEmpty())throw new IOException("Install session already pending");
  PackageInstaller.SessionParams cfg=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
  cfg.setAppPackageName(c.getPackageName());cfg.setSize(size);
  cfg.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
  if(android.os.Build.VERSION.SDK_INT>=33)cfg.setPackageSource(PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE);
  int id=pi.createSession(cfg);boolean submitted=false;
  try(PackageInstaller.Session s=pi.openSession(id)){
   try(InputStream in=new FileInputStream(apk);OutputStream out=s.openWrite("base.apk",0,size)){
    byte[] b=new byte[BUFFER];for(int n;(n=in.read(b))!=-1;)out.write(b,0,n);s.fsync(out);
   }
   Intent i=new Intent(c,UpdateReceiver.class);
   s.commit(PendingIntent.getBroadcast(c,id,i,PendingIntent.FLAG_MUTABLE|PendingIntent.FLAG_ONE_SHOT).getIntentSender());
   submitted=true;
  }finally{if(!submitted)try{pi.abandonSession(id);}catch(RuntimeException ignored){}}
 }
}

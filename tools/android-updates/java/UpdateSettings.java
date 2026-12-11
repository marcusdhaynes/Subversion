package somniel.updates;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public final class UpdateSettings extends Activity {
 static final int JOB=8227;
 static final AtomicBoolean BUSY=new AtomicBoolean();
 static android.content.SharedPreferences prefs(Context c){return c.getSharedPreferences("somniel_android_updates",0);}
 static boolean enabled(Context c){return prefs(c).getBoolean("automatic",false);}
 static void status(Context c,String v){prefs(c).edit().putString("last_status",v).apply();}
 static void schedule(Context c){
  if(android.os.Build.VERSION.SDK_INT<31 || Channel.BASE.isEmpty())return;
  android.app.job.JobScheduler j=c.getSystemService(android.app.job.JobScheduler.class);
  if(!enabled(c)){j.cancel(JOB);return;}
  if(j.getPendingJob(JOB)==null)j.schedule(new JobInfo.Builder(JOB,new ComponentName(c,UpdateJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(30*60*1000L).setPersisted(true).build());
 }
 @Override public void onCreate(Bundle b){super.onCreate(b);}
 @Override public void onResume(){super.onResume();show();}
 void show(){
  LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setPadding(36,36,36,36);
  TextView info=new TextView(this);info.setText("Automatic Android updates (optional). Android may still require approval. "+prefs(this).getString("last_status","No update check yet."));layout.addView(info);
  if(android.os.Build.VERSION.SDK_INT<31){info.setText("Automatic APK updates require Android 12 or newer. Use the official release page instead.");setContentView(layout);return;}
  if(Channel.BASE.isEmpty()){info.setText("No production update channel is configured for this test build.");setContentView(layout);return;}
  Switch toggle=new Switch(this);toggle.setText("Check for and install signed updates automatically");toggle.setChecked(enabled(this));layout.addView(toggle);
  toggle.setOnCheckedChangeListener((v,on)->{prefs(this).edit().putBoolean("automatic",on).apply();schedule(this);});
  Button permit=new Button(this);permit.setText("Android install permission");layout.addView(permit);
  permit.setOnClickListener(v->{Intent i=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName()));startActivity(i);});
  Button check=new Button(this);check.setText("Check now");layout.addView(check);
  check.setOnClickListener(v->{check.setEnabled(false);Context c=getApplicationContext();new Thread(()->{run(c,true,null);runOnUiThread(this::show);}).start();});
  Button release=new Button(this);release.setText("Open official Android release");layout.addView(release);
  release.setOnClickListener(v->startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(Channel.BASE+"tag/android-stable"))));
  setContentView(layout);
 }
 static HttpURLConnection connect(String url) throws Exception{
  for(int i=0;i<5;i++){
   URL u=new URL(url);
   if(!"https".equals(u.getProtocol()) || u.getUserInfo()!=null || u.getPort()!=-1 || !java.util.Set.of("github.com","release-assets.githubusercontent.com","objects.githubusercontent.com").contains(u.getHost()))throw new SecurityException("Unapproved update host");
   HttpURLConnection h=(HttpURLConnection)u.openConnection();h.setConnectTimeout(12000);h.setReadTimeout(20000);h.setInstanceFollowRedirects(false);h.setRequestProperty("Cache-Control","no-cache");
   int code=h.getResponseCode();
   if(code>=300 && code<400){String where=h.getHeaderField("Location");h.disconnect();if(where==null)throw new IOException("Missing redirect");url=new URL(u,where).toString();continue;}
   if(code!=200){h.disconnect(); throw new IOException("Release HTTP "+code);}
   return h;
  }
  throw new IOException("Too many redirects");
 }
 static void bounded(String url,OutputStream out,long limit) throws Exception{
  HttpURLConnection h=connect(url);
  try(InputStream in=h.getInputStream()){
   byte[] b=new byte[VerifiedInstall.BUFFER];long size=0, deadline=android.os.SystemClock.elapsedRealtime()+120000;
   for(int n;(n=in.read(b))!=-1;){size+=n;if(android.os.SystemClock.elapsedRealtime()>deadline)throw new IOException("Update deadline exceeded");if(size>limit)throw new IOException("Update exceeds declared size");out.write(b,0,n);}
  }finally{h.disconnect();}
 }
 static boolean appVisible(){
  ActivityManager.RunningAppProcessInfo p=new ActivityManager.RunningAppProcessInfo();
  ActivityManager.getMyMemoryState(p);
  return p.importance<=ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE;
 }
 static void run(Context c,boolean manual,AtomicBoolean stopped){
  if(android.os.Build.VERSION.SDK_INT<31 || !(manual||enabled(c)) || !BUSY.compareAndSet(false,true))return;
  File apk=null;
  try{
   if(Channel.BASE.isEmpty()){status(c,"This build is not provisioned for updates.");return;}
   if(!manual && appVisible())return;
   if(!c.getPackageManager().canRequestPackageInstalls()){status(c,"Android install permission is not enabled.");return;}
   ByteArrayOutputStream b=new ByteArrayOutputStream();bounded(Channel.BASE+"download/android-stable/android-update.json",b,16384);
   JSONObject m=new JSONObject(b.toString(StandardCharsets.UTF_8.name()));
   if(m.getInt("schema")!=1)throw new SecurityException("Unsupported update manifest");
   long version=m.getLong("versionCode");
   String expected=Channel.BASE+"download/android-v"+version+"/Android.apk";
   long old=c.getPackageManager().getPackageInfo(c.getPackageName(),0).getLongVersionCode();
   if(version<=old){status(c,"You’re up to date.");return;}
   if(version>2100000000 || !c.getPackageName().equals(m.getString("packageName")) || !expected.equals(m.getString("apkUrl")) || !Channel.CERT.equals(m.getString("signerSha256")))throw new SecurityException("Invalid release manifest");
   if(!manual && prefs(c).getLong("requires_action",0)==version)return;
   apk=File.createTempFile("somniel-update-", ".apk",c.getCacheDir());
   try(FileOutputStream out=new FileOutputStream(apk)){bounded(expected,out,VerifiedInstall.MAX);}
   long size=apk.length();
   VerifiedInstall.verify(c,apk,size,m.getString("sha256"),version,Channel.CERT);
   if(!(manual||enabled(c)) || (!manual && appVisible()) || (stopped!=null&&stopped.get()))return;
   prefs(c).edit().putLong("attempt",version).commit();
   status(c,"Handed verified update to Android.");
   VerifiedInstall.install(c,apk,size);
  }catch(Exception e){status(c,"No update installed. Try the official release if the problem continues.");android.util.Log.w("SomnielUpdater",e.getClass().getSimpleName()+": "+e.getMessage());}
  finally{if(apk!=null)apk.delete();BUSY.set(false);}
 }
}

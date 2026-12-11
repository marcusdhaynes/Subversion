package somniel.updates;
import android.content.*;
import android.content.pm.PackageInstaller;
public final class UpdateReceiver extends BroadcastReceiver{
 @Override public void onReceive(Context c,Intent i){
  if(Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())){UpdateSettings.schedule(c);return;}
  int code=i.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
  if(code==PackageInstaller.STATUS_SUCCESS){UpdateSettings.status(c,"Update installed.");UpdateSettings.prefs(c).edit().remove("requires_action").apply();}
  else if(code==PackageInstaller.STATUS_PENDING_USER_ACTION){
   UpdateSettings.prefs(c).edit().putLong("requires_action",UpdateSettings.prefs(c).getLong("attempt",0)).apply();
   try{c.getPackageManager().getPackageInstaller().abandonSession(i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1));}catch(RuntimeException ignored){}
   UpdateSettings.status(c,"Android requires approval. Open the official release to install manually.");
  }else{
   UpdateSettings.prefs(c).edit().putLong("requires_action",UpdateSettings.prefs(c).getLong("attempt",0)).apply();
   UpdateSettings.status(c,"Android declined the update. Open the official release for manual installation.");
  }
 }
}

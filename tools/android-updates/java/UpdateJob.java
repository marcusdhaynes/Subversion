package somniel.updates;
import android.app.job.JobParameters;
import android.app.job.JobService;
import java.util.concurrent.atomic.AtomicBoolean;
public final class UpdateJob extends JobService {
 private AtomicBoolean active;
 @Override public boolean onStartJob(JobParameters p){final AtomicBoolean stopped=new AtomicBoolean();active=stopped;new Thread(()->{try{UpdateSettings.run(getApplicationContext(),false,stopped);}finally{if(!stopped.get())jobFinished(p,false);}}).start();return true;}
 @Override public boolean onStopJob(JobParameters p){if(active!=null)active.set(true);return true;}
}

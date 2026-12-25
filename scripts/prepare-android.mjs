import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');

if (!fs.existsSync(androidDir)) {
  console.error('ERROR: android/ directory does not exist. Run "npx cap add android" first.');
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const appVersion = process.env.APP_VERSION || pkg.version || '1.3.0';
const buildNum = Math.max(1, parseInt(process.env.BUILD_NUM || '1', 10) || 1);

// 1. Apply Breaking 24 Sports launcher icons
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
let iconsCopied = 0;
for (const density of densities) {
  const src = path.join(root, 'public', 'android-icons', `ic_launcher_${density}.png`);
  const destDir = path.join(androidDir, 'app', 'src', 'main', 'res', `mipmap-${density}`);
  if (fs.existsSync(src)) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, path.join(destDir, 'ic_launcher.png'));
    fs.copyFileSync(src, path.join(destDir, 'ic_launcher_round.png'));
    fs.copyFileSync(src, path.join(destDir, 'ic_launcher_foreground.png'));
    iconsCopied += 1;
  }
}
// Remove adaptive icon XMLs so PNG icons render identically on every Android launcher
const adaptiveDir = path.join(androidDir, 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');
if (fs.existsSync(adaptiveDir)) {
  fs.rmSync(adaptiveDir, { recursive: true, force: true });
}
console.log(`Applied launcher icons for ${iconsCopied}/${densities.length} densities.`);

// 2. Sync versionCode & versionName in android/app/build.gradle
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  if (/versionCode\s+\d+/.test(gradle)) {
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${buildNum}`);
  }
  if (/versionName\s+"[^"]*"/.test(gradle)) {
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${appVersion}"`);
  }
  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log(`Synced android/app/build.gradle -> versionName="${appVersion}", versionCode=${buildNum}`);
}

// 3. Ensure safe Gradle memory & AndroidX settings in android/gradle.properties
const gradlePropsPath = path.join(androidDir, 'gradle.properties');
let gradleProps = fs.existsSync(gradlePropsPath) ? fs.readFileSync(gradlePropsPath, 'utf8') : '';
const ensureProp = (key, value) => {
  const re = new RegExp(`^${key.replace(/\./g, '\\.')}=.*$`, 'm');
  if (re.test(gradleProps)) {
    gradleProps = gradleProps.replace(re, `${key}=${value}`);
  } else {
    gradleProps = `${gradleProps.trimEnd()}\n${key}=${value}\n`;
  }
};
ensureProp('org.gradle.jvmargs', '-Xmx2048m -Dfile.encoding=UTF-8');
ensureProp('android.useAndroidX', 'true');
ensureProp('android.nonTransitiveRClass', 'true');

// Read compileSdkVersion from android/variables.gradle so AGP doesn't complain
const varsGradlePath = path.join(androidDir, 'variables.gradle');
let compileSdk = '37';
if (fs.existsSync(varsGradlePath)) {
  const varsGradle = fs.readFileSync(varsGradlePath, 'utf8');
  const match = varsGradle.match(/compileSdkVersion\s*=\s*(\d+)/);
  if (match) compileSdk = match[1];
}
ensureProp('android.suppressUnsupportedCompileSdk', compileSdk);
fs.writeFileSync(gradlePropsPath, gradleProps.trimStart(), 'utf8');
console.log(`Updated android/gradle.properties (compileSdk=${compileSdk}).`);

// 4. Patch AndroidManifest.xml with required permissions, optional hardware features, hardware accel & rotation
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    'android.permission.INTERNET',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.WAKE_LOCK',
  ];
  const missingPerms = permissions
    .filter((p) => !xml.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n');
  if (missingPerms) {
    xml = xml.replace('</manifest>', `${missingPerms}\n</manifest>`);
    console.log(`Added permissions:\n${missingPerms}`);
  }

  const features = [
    'android.hardware.camera',
    'android.hardware.camera.autofocus',
    'android.hardware.microphone',
  ];
  const missingFeatures = features
    .filter((f) => !xml.includes(f))
    .map((f) => `    <uses-feature android:name="${f}" android:required="false" />`)
    .join('\n');
  if (missingFeatures) {
    xml = xml.replace('</manifest>', `${missingFeatures}\n</manifest>`);
    console.log(`Added optional hardware features:\n${missingFeatures}`);
  }

  if (xml.includes('<application') && !xml.includes('android:hardwareAccelerated=')) {
    xml = xml.replace('<application', '<application android:hardwareAccelerated="true"');
  }

  // Android 11+ (API 30+) package visibility for Text-to-Speech engine (required for free offline voice!)
  if (!xml.includes('android.intent.action.TTS_SERVICE')) {
    const ttsQuery = `    <queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>\n`;
    xml = xml.replace('</manifest>', `${ttsQuery}</manifest>`);
    console.log('Added Android 11+ <queries> TTS_SERVICE intent for native free commentary voice.');
  }

  const fullConfig =
    'orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density';
  const activityRe = /<activity\b[^>]*android:name="\.MainActivity"[^>]*>/;
  if (activityRe.test(xml)) {
    xml = xml.replace(activityRe, (tag) => {
      let next = tag;
      if (/android:screenOrientation="[^"]*"/.test(next)) {
        next = next.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="fullUser"');
      } else {
        next = next.replace(/>$/, ' android:screenOrientation="fullUser">');
      }
      if (!/android:hardwareAccelerated=/.test(next)) {
        next = next.replace(/>$/, ' android:hardwareAccelerated="true">');
      }
      if (/android:configChanges="[^"]*"/.test(next)) {
        next = next.replace(/android:configChanges="[^"]*"/, `android:configChanges="${fullConfig}"`);
      } else {
        next = next.replace(/>$/, ` android:configChanges="${fullConfig}">`);
      }
      return next;
    });
    console.log('Patched MainActivity attributes in AndroidManifest.xml.');
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
}

// 5. Find & patch MainActivity.java cleanly (keeps Capacitor's built-in BridgeWebChromeClient intact!)
const findMainActivity = (dir) => {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
};

const defaultMainActivity = path.join(
  androidDir,
  'app',
  'src',
  'main',
  'java',
  'com',
  'breaking24sports',
  'app',
  'MainActivity.java'
);
const mainActivityPath = fs.existsSync(defaultMainActivity)
  ? defaultMainActivity
  : findMainActivity(path.join(androidDir, 'app', 'src', 'main', 'java'));

if (mainActivityPath) {
  const existing = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = existing.match(/^package\s+([\w.]+);/m);
  const pkgName = pkgMatch ? pkgMatch[1] : 'com.breaking24sports.app';

  const javaSrc = `package ${pkgName};

import android.Manifest;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private static final int MEDIA_PERM_CODE = 1042;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        requestMediaPermissionsIfNeeded();
        initAndroidTts();
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView wv = getBridge().getWebView();
            WebSettings settings = wv.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            wv.addJavascriptInterface(new ScreenBridge(), "AndroidScreen");
            wv.addJavascriptInterface(new TtsBridge(), "AndroidTTS");
        }
    }

    private void initAndroidTts() {
        try {
            tts = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    ttsReady = true;
                    Locale hiIn = Locale.forLanguageTag("hi-IN");
                    int hiSupport = tts.isLanguageAvailable(hiIn);
                    if (hiSupport >= TextToSpeech.LANG_AVAILABLE) {
                        tts.setLanguage(hiIn);
                    } else {
                        tts.setLanguage(Locale.forLanguageTag("en-IN"));
                    }
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {}

                        @Override
                        public void onDone(String utteranceId) {
                            notifyJsTtsDone(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId) {
                            notifyJsTtsDone(utteranceId);
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            notifyJsTtsDone(utteranceId);
                        }
                    });
                }
            });
        } catch (Exception ignored) {
            ttsReady = false;
        }
    }

    private void notifyJsTtsDone(final String utteranceId) {
        if (utteranceId == null) return;
        final String safeId = utteranceId.replace("\\\\", "").replace("'", "");
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                    "if(window.__onAndroidTtsDone){window.__onAndroidTtsDone('" + safeId + "');}",
                    null
                );
            }
        });
    }

    private Locale pickBestLocale(String langTag) {
        if (tts == null) return Locale.ENGLISH;
        String[] candidates = "hi-IN".equals(langTag)
            ? new String[]{ "hi-IN", "en-IN", "en-US" }
            : new String[]{ "en-IN", "hi-IN", "en-US" };
        for (String tag : candidates) {
            Locale loc = Locale.forLanguageTag(tag);
            int res = tts.isLanguageAvailable(loc);
            if (res >= TextToSpeech.LANG_AVAILABLE) {
                return loc;
            }
        }
        return Locale.getDefault();
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
            ttsReady = false;
        }
        super.onDestroy();
    }

    private void requestMediaPermissionsIfNeeded() {
        boolean needCam = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            != PackageManager.PERMISSION_GRANTED;
        boolean needMic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED;
        if (needCam || needMic) {
            ActivityCompat.requestPermissions(
                this,
                new String[]{ Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO },
                MEDIA_PERM_CODE
            );
        }
    }

    private class ScreenBridge {
        @JavascriptInterface
        public void setOrientation(final String mode) {
            runOnUiThread(() -> {
                if ("landscape".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
                }
            });
        }

        @JavascriptInterface
        public void requestCameraPermission() {
            runOnUiThread(() -> requestMediaPermissionsIfNeeded());
        }
    }

    private class TtsBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return true;
        }

        @JavascriptInterface
        public boolean isReady() {
            return ttsReady && tts != null;
        }

        @JavascriptInterface
        public void speak(
            final String text,
            final String langTag,
            final float rate,
            final float pitch,
            final float volume,
            final String utteranceId
        ) {
            runOnUiThread(() -> {
                if (tts == null || !ttsReady || text == null || text.trim().isEmpty()) {
                    notifyJsTtsDone(utteranceId);
                    return;
                }
                try {
                    tts.setLanguage(pickBestLocale(langTag));
                    tts.setSpeechRate(Math.max(0.6f, Math.min(1.6f, rate)));
                    tts.setPitch(Math.max(0.6f, Math.min(1.6f, pitch)));
                    Bundle params = new Bundle();
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, volume)));
                    int result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                    if (result != TextToSpeech.SUCCESS) {
                        notifyJsTtsDone(utteranceId);
                    }
                } catch (Exception ignored) {
                    notifyJsTtsDone(utteranceId);
                }
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                if (tts != null) {
                    try {
                        tts.stop();
                    } catch (Exception ignored) {}
                }
            });
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, javaSrc, 'utf8');
  console.log(`Patched ${path.relative(root, mainActivityPath)} (package ${pkgName}).`);
} else {
  console.warn('WARNING: MainActivity.java not found; skipped Java patch.');
}

// 6. Export compileSdk for GitHub Actions if GITHUB_OUTPUT is set
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `compile_sdk=${compileSdk}\n`);
}
console.log('Android project preparation complete!');

package com.tpn.adbautoenable;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

/**
 * Runs the user-defined boot commands (CustomCmdStore) over the app's own adb
 * connection. One command failing never stops the rest; the per-command result
 * is recorded so the web UI can show what happened on the last run.
 */
final class CustomCmdRunner {
    private static final String TAG = "ADBAutoEnable";
    /** Appended so the shell's exit code survives the stream (adb streams have no exit status). */
    private static final String EXIT_MARKER = "; echo __ADB_AUTO_EXIT__$?";
    private static final int PER_COMMAND_TIMEOUT_MS = 15000;

    private CustomCmdRunner() {
    }

    static final class Result {
        final String id;
        final String command;
        final boolean success;
        final String output;

        Result(String id, String command, boolean success, String output) {
            this.id = id;
            this.command = command;
            this.success = success;
            this.output = output;
        }
    }

    /**
     * Executes every enabled command in order. Returns null when the command
     * list is empty; otherwise a JSON array of per-command results, also stored
     * under CustomCmdStore.KEY_LAST_RESULT for the web UI.
     */
    static String runAll(Context context, SharedPreferences prefs) {
        List<CustomCmdStore.Command> commands = CustomCmdStore.load(prefs);
        boolean anyEnabled = false;
        for (CustomCmdStore.Command command : commands) {
            if (command.enabled) {
                anyEnabled = true;
                break;
            }
        }
        if (!anyEnabled) {
            Log.i(TAG, "Custom commands: nothing enabled, skipping");
            return null;
        }

        AdbHelper adbHelper = new AdbHelper(context);
        AdbEndpoint endpoint = discover(context, adbHelper, prefs);
        if (endpoint == null) {
            String message = "adb endpoint not reachable; custom commands skipped";
            Log.w(TAG, "Custom commands: " + message);
            storeFailure(prefs, commands, message);
            return null;
        }

        JSONArray results = new JSONArray();
        int failed = 0;
        for (CustomCmdStore.Command command : commands) {
            if (!command.enabled) continue;
            Result result = adbHelper.runShellForCustomCmd(
                    endpoint.host, endpoint.port,
                    CustomCmdStore.stripAdbShellPrefix(command.text),
                    PER_COMMAND_TIMEOUT_MS);
            if (!result.success) failed++;
            Log.i(TAG, "Custom command " + (result.success ? "OK" : "FAILED")
                    + ": " + command.text
                    + (result.output.isEmpty() ? "" : " -> " + trim(result.output, 200)));
            try {
                results.put(new JSONObject()
                        .put("id", command.id)
                        .put("command", command.text)
                        .put("success", result.success)
                        .put("output", trim(result.output, 500)));
            } catch (Exception e) {
                // Plain strings; unreachable.
            }
        }
        String json = results.toString();
        prefs.edit().putString(CustomCmdStore.KEY_LAST_RESULT, json).apply();
        Log.i(TAG, "Custom commands finished: " + (results.length() - failed) + "/"
                + results.length() + " succeeded");
        return json;
    }

    /** A short human-readable summary for Last Boot Status, e.g. "custom cmds 4/4 OK". */
    static String summary(String resultsJson) {
        if (resultsJson == null) return null;
        try {
            JSONArray array = new JSONArray(resultsJson);
            int ok = 0;
            for (int i = 0; i < array.length(); i++) {
                if (array.optJSONObject(i) != null
                        && array.getJSONObject(i).optBoolean("success", false)) {
                    ok++;
                }
            }
            return "custom cmds " + ok + "/" + array.length() + (ok == array.length() ? " OK" : " (some failed)");
        } catch (Exception e) {
            return null;
        }
    }

    private static AdbEndpoint discover(Context context, AdbHelper adbHelper, SharedPreferences prefs) {
        AdbEndpoint endpoint = AdbDiscovery.discover(context);
        if (endpoint != null) return endpoint;
        int cachedPort = prefs.getInt("last_port", -1);
        return AdbPortScanner.find(context, cachedPort,
                candidate -> adbHelper.connect(candidate.host, candidate.port));
    }

    private static void storeFailure(SharedPreferences prefs,
                                     List<CustomCmdStore.Command> commands, String message) {
        JSONArray results = new JSONArray();
        for (CustomCmdStore.Command command : commands) {
            if (!command.enabled) continue;
            try {
                results.put(new JSONObject()
                        .put("id", command.id)
                        .put("command", command.text)
                        .put("success", false)
                        .put("output", message));
            } catch (Exception e) {
                // Plain strings; unreachable.
            }
        }
        prefs.edit().putString(CustomCmdStore.KEY_LAST_RESULT, results.toString()).apply();
    }

    private static String trim(String text, int max) {
        if (text == null) return "";
        String oneLine = text.replace('\r', ' ').replace('\n', ' ').trim();
        return oneLine.length() <= max ? oneLine : oneLine.substring(0, max) + "...";
    }

    /** Marker contract shared with AdbHelper.runShellForCustomCmd. */
    static String exitMarker() {
        return EXIT_MARKER;
    }
}

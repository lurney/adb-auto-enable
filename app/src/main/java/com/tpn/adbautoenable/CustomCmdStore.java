package com.tpn.adbautoenable;

import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Storage for the user-defined shell commands that run after a successful boot
 * configuration. The list is kept as a JSON array in one SharedPreferences
 * string so the order, the text and the enabled flag travel together.
 */
final class CustomCmdStore {
    static final String KEY_COMMANDS = "custom_boot_commands";
    static final String KEY_LAST_RESULT = "custom_boot_last_result";
    private static final int MAX_COMMANDS = 50;
    private static final int MAX_COMMAND_LENGTH = 2000;

    static final class Command {
        final String id;
        final String text;
        final boolean enabled;

        Command(String id, String text, boolean enabled) {
            this.id = id;
            this.text = text;
            this.enabled = enabled;
        }
    }

    private CustomCmdStore() {
    }

    static List<Command> load(SharedPreferences prefs) {
        List<Command> commands = new ArrayList<>();
        String json = prefs.getString(KEY_COMMANDS, null);
        if (json == null || json.isEmpty()) {
            return commands;
        }
        try {
            JSONArray array = new JSONArray(json);
            for (int i = 0; i < array.length() && i < MAX_COMMANDS; i++) {
                JSONObject object = array.optJSONObject(i);
                if (object == null) continue;
                String id = object.optString("id", "");
                String text = object.optString("text", "").trim();
                boolean enabled = object.optBoolean("enabled", true);
                if (id.isEmpty() || text.isEmpty()) continue;
                commands.add(new Command(id, text, enabled));
            }
        } catch (JSONException e) {
            // Corrupt or hand-edited storage: start from an empty list rather
            // than crashing the boot flow.
        }
        return commands;
    }

    /** Validates and persists a list received from the web API. Returns an error message, or null. */
    static String save(SharedPreferences prefs, JSONArray array) {
        if (array.length() > MAX_COMMANDS) {
            return "Too many commands (max " + MAX_COMMANDS + ")";
        }
        JSONArray clean = new JSONArray();
        for (int i = 0; i < array.length(); i++) {
            JSONObject object = array.optJSONObject(i);
            if (object == null) {
                return "Entry " + (i + 1) + " is not an object";
            }
            String id = object.optString("id", "").trim();
            String text = object.optString("text", "").trim();
            boolean enabled = object.optBoolean("enabled", true);
            if (id.isEmpty()) {
                return "Entry " + (i + 1) + " has no id";
            }
            if (text.isEmpty()) {
                return "Entry " + (i + 1) + " has an empty command";
            }
            if (text.length() > MAX_COMMAND_LENGTH) {
                return "Entry " + (i + 1) + " is longer than " + MAX_COMMAND_LENGTH + " characters";
            }
            try {
                clean.put(new JSONObject()
                        .put("id", id)
                        .put("text", text)
                        .put("enabled", enabled));
            } catch (JSONException e) {
                return "Entry " + (i + 1) + " could not be stored";
            }
        }
        prefs.edit().putString(KEY_COMMANDS, clean.toString()).apply();
        return null;
    }

    static String toJson(List<Command> commands) {
        JSONArray array = new JSONArray();
        for (Command command : commands) {
            try {
                array.put(new JSONObject()
                        .put("id", command.id)
                        .put("text", command.text)
                        .put("enabled", command.enabled));
            } catch (JSONException e) {
                // Unreachable for these plain string/boolean values.
            }
        }
        return array.toString();
    }

    /**
     * Normalises a user-entered command for execution over an already-open adb
     * shell stream: leading "adb shell" (with optional -s serial) is stripped
     * because the runner is the shell itself.
     */
    static String stripAdbShellPrefix(String text) {
        String command = text.trim();
        String lower = command.toLowerCase(java.util.Locale.ROOT);
        if (!lower.startsWith("adb")) {
            return command;
        }
        // adb [-s SERIAL] shell <command>
        String rest = command.substring(3).trim();
        String restLower = rest.toLowerCase(java.util.Locale.ROOT);
        if (restLower.startsWith("-s")) {
            // skip "-s" and the serial token after it
            int space = rest.indexOf(' ');
            if (space < 0) return command;
            rest = rest.substring(space + 1).trim();
            space = rest.indexOf(' ');
            if (space < 0) return command;
            rest = rest.substring(space + 1).trim();
            restLower = rest.toLowerCase(java.util.Locale.ROOT);
        }
        if (restLower.startsWith("shell")) {
            rest = rest.substring(5).trim();
            return rest.isEmpty() ? command : rest;
        }
        return command;
    }
}

package com.tpn.adbautoenable;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class CustomCmdStoreTest {

    @Test
    public void stripsAdbShellPrefix() {
        assertEquals("settings get system screen_off_timeout",
                CustomCmdStore.stripAdbShellPrefix("adb shell settings get system screen_off_timeout"));
        assertEquals("dumpsys battery set ac 1",
                CustomCmdStore.stripAdbShellPrefix("adb shell dumpsys battery set ac 1"));
        assertEquals("getprop ro.build.version.sdk",
                CustomCmdStore.stripAdbShellPrefix("adb -s emulator-5554 shell getprop ro.build.version.sdk"));
    }

    @Test
    public void keepsCommandsWithoutPrefix() {
        assertEquals("settings put system screen_off_timeout 2147483647",
                CustomCmdStore.stripAdbShellPrefix("settings put system screen_off_timeout 2147483647"));
        assertEquals("dumpsys battery set status 2",
                CustomCmdStore.stripAdbShellPrefix("  dumpsys battery set status 2  "));
    }

    @Test
    public void keepsOddAdbLookalikesUnchanged() {
        // "adb" without "shell" is not a prefix we understand; leave it to the shell.
        assertEquals("adb devices", CustomCmdStore.stripAdbShellPrefix("adb devices"));
        assertEquals("adb shell", CustomCmdStore.stripAdbShellPrefix("adb shell"));
        assertEquals("adblock run", CustomCmdStore.stripAdbShellPrefix("adblock run"));
    }

    @Test
    public void caseInsensitivePrefix() {
        assertEquals("id", CustomCmdStore.stripAdbShellPrefix("ADB SHELL id"));
        assertEquals("id", CustomCmdStore.stripAdbShellPrefix("Adb Shell id"));
    }
}

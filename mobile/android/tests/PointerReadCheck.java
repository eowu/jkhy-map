package com.fullmapvision.mobile;

import java.lang.reflect.Method;
import java.lang.reflect.InvocationTargetException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

// After build: javac -cp build/classes:$ANDROID_SDK_ROOT/platforms/android-34/android.jar -d build/classes tests/PointerReadCheck.java
// java -cp build/classes:$ANDROID_SDK_ROOT/platforms/android-34/android.jar com.fullmapvision.mobile.PointerReadCheck
public final class PointerReadCheck {
    public static void main(String[] args) throws Exception {
        Method pointer = NativeCapture.class.getDeclaredMethod("readPointer", byte[].class, int.class);
        Method integer = NativeCapture.class.getDeclaredMethod("readLong", byte[].class, int.class);
        pointer.setAccessible(true);
        integer.setAccessible(true);
        for (long raw : new long[]{0L, 0x7972ad8170L, 0xb400007972ad8170L}) {
            byte[] bytes = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putLong(raw).array();
            if ((Long) pointer.invoke(null, bytes, 0) != (raw & 0x00ffffffffffffffL)) throw new AssertionError("pointer");
            if ((Long) integer.invoke(null, bytes, 0) != raw) throw new AssertionError("integer changed");
        }
        Method read = NativeCapture.class.getDeclaredMethod("readMemory", int.class, long.class, int.class);
        read.setAccessible(true);
        for (long invalid : new long[]{0L, -4096L, Long.MAX_VALUE}) {
            try {
                read.invoke(null, 1, invalid, 8);
                throw new AssertionError("invalid address accepted");
            } catch (InvocationTargetException error) {
                NativeCapture.CaptureError cause = (NativeCapture.CaptureError) error.getCause();
                if (!"MEMORY_READ_FAILED".equals(cause.code)) throw new AssertionError(cause.code);
            }
        }
        System.out.println("Pointer and integer checks passed");
    }
}

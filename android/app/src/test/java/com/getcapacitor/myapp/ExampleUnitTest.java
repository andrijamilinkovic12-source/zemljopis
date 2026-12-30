package com.getcapacitor.myapp;

import static org.junit.Assert.*;
import org.junit.Test;
import com.zemljopis.app.BuildConfig;

public class ExampleUnitTest {
    @Test public void variantMatchesConfiguration() {
        assertEquals(BuildConfig.class.getPackage().getName(), BuildConfig.APPLICATION_ID);
        assertTrue(BuildConfig.VERSION_CODE > 0);
        assertFalse(BuildConfig.VERSION_NAME.isEmpty());
        assertEquals("debug".equals(BuildConfig.BUILD_TYPE), BuildConfig.DEBUG);
    }
}

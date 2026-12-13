#!/usr/bin/env node
/**
 * Compiles and runs pure-JVM unit tests in native/android/test/TaktNativeLogicTest.java
 * using the local JDK (javac + java) with a minimal JUnit 4 Assert/@Test harness.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const NATIVE_DIR = path.join(ROOT, 'native', 'android');

const PKG = 'id.my.ohternyatapedia.takt';
const PKG_PATH = PKG.replaceAll('.', path.sep);

const PURE_SOURCES = [
  'ErrorKind.java',
  'ResolveException.java',
  'PlaybackErrorPolicy.java',
  'AudioStreamSelector.java',
  'RadioFilter.java',
  'UriSecurityValidator.java',
  'OfflineCachePolicy.java',
  'TaktVaultValidator.java',
  'TaktBoostMapper.java',
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-java-test-'));
const srcDir = path.join(tmpDir, 'src');
const outDir = path.join(tmpDir, 'out');
fs.mkdirSync(path.join(srcDir, PKG_PATH), { recursive: true });
fs.mkdirSync(path.join(srcDir, 'org', 'junit'), { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

try {
  // Minimal JUnit 4 annotations & Assert compatible with TaktNativeLogicTest
  fs.writeFileSync(
    path.join(srcDir, 'org', 'junit', 'Test.java'),
    `package org.junit;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
@Retention(RetentionPolicy.RUNTIME)
public @interface Test {}
`
  );

  fs.writeFileSync(
    path.join(srcDir, 'org', 'junit', 'Assert.java'),
    `package org.junit;
import java.util.Objects;
public class Assert {
  public static void assertEquals(Object expected, Object actual) {
    if (!Objects.equals(expected, actual)) {
      throw new AssertionError("Expected <" + expected + "> but was <" + actual + ">");
    }
  }
  public static void assertEquals(long expected, long actual) {
    if (expected != actual) {
      throw new AssertionError("Expected <" + expected + "> but was <" + actual + ">");
    }
  }
  public static void assertTrue(boolean cond) {
    if (!cond) throw new AssertionError("Expected true but was false");
  }
  public static void assertFalse(boolean cond) {
    if (cond) throw new AssertionError("Expected false but was true");
  }
  public static void assertNull(Object obj) {
    if (obj != null) throw new AssertionError("Expected null but was <" + obj + ">");
  }
  public static void assertNotNull(Object obj) {
    if (obj == null) throw new AssertionError("Expected non-null");
  }
}
`
  );

  fs.writeFileSync(
    path.join(srcDir, 'org', 'junit', 'SimpleRunner.java'),
    `package org.junit;
import java.lang.reflect.Method;
public class SimpleRunner {
  public static void main(String[] args) throws Exception {
    Class<?> cls = Class.forName(args[0]);
    int passed = 0;
    int failed = 0;
    for (Method m : cls.getDeclaredMethods()) {
      if (m.isAnnotationPresent(Test.class)) {
        Object inst = cls.getDeclaredConstructor().newInstance();
        try {
          m.invoke(inst);
          System.out.println("  PASS " + cls.getSimpleName() + "." + m.getName());
          passed++;
        } catch (Throwable t) {
          Throwable cause = t.getCause() != null ? t.getCause() : t;
          System.err.println("  FAIL " + cls.getSimpleName() + "." + m.getName() + ": " + cause);
          failed++;
        }
      }
    }
    System.out.println("Java unit tests: " + passed + " passed, " + failed + " failed.");
    if (failed > 0 || passed == 0) {
      System.exit(1);
    }
  }
}
`
  );

  const filesToCompile = [
    path.join(srcDir, 'org', 'junit', 'Test.java'),
    path.join(srcDir, 'org', 'junit', 'Assert.java'),
    path.join(srcDir, 'org', 'junit', 'SimpleRunner.java'),
  ];

  for (const name of PURE_SOURCES) {
    const raw = fs.readFileSync(path.join(NATIVE_DIR, name), 'utf8');
    const dst = path.join(srcDir, PKG_PATH, name);
    fs.writeFileSync(dst, raw.replaceAll('__TAKT_PACKAGE__', PKG), 'utf8');
    filesToCompile.push(dst);
  }

  const testRaw = fs.readFileSync(path.join(NATIVE_DIR, 'test', 'TaktNativeLogicTest.java'), 'utf8');
  const testDst = path.join(srcDir, PKG_PATH, 'TaktNativeLogicTest.java');
  fs.writeFileSync(testDst, testRaw.replaceAll('__TAKT_PACKAGE__', PKG), 'utf8');
  filesToCompile.push(testDst);

  execFileSync('javac', ['-encoding', 'UTF-8', '-d', outDir, ...filesToCompile], { stdio: 'inherit' });
  execFileSync('java', ['-cp', outDir, 'org.junit.SimpleRunner', `${PKG}.TaktNativeLogicTest`], {
    stdio: 'inherit',
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

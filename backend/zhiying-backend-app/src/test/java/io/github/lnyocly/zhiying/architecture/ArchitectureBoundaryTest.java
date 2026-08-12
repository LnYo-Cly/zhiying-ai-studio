package io.github.lnyocly.zhiying.architecture;

import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

class ArchitectureBoundaryTest {
    private static final String BASE_PACKAGE = "io.github.lnyocly.zhiying";
    private static final List<String> MODULES = List.of(
            "zhiying-backend-types",
            "zhiying-backend-domain",
            "zhiying-backend-infrastructure",
            "zhiying-backend-api",
            "zhiying-backend-case",
            "zhiying-backend-trigger",
            "zhiying-backend-app");
    private static final Pattern INTERNAL_DEPENDENCY = Pattern.compile(
            "(?s)<dependency>\\s*<groupId>\\$\\{project\\.groupId}</groupId>\\s*<artifactId>([^<]+)</artifactId>");

    @Test
    void javaSourceSizeIsBounded() throws IOException {
        Path root = projectRoot();
        Properties exceptions = loadSizeExceptions(root);
        List<String> violations = new ArrayList<>();
        Set<String> observedExceptions = new java.util.HashSet<>();

        for (Path source : mainJavaFiles(root)) {
            String relative = normalize(root.relativize(source));
            int lines = Files.readAllLines(source, StandardCharsets.UTF_8).size();
            if (lines > 600) {
                violations.add(relative + " has " + lines + " lines; maximum is 600");
            } else if (lines > 500) {
                String registration = exceptions.getProperty(relative);
                if (registration == null || !registration.contains("owner=")
                        || !registration.contains("expires=") || !registration.contains("reason=")) {
                    violations.add(relative + " has " + lines
                            + " lines; register owner, expires and reason in architecture/source-size-exceptions.properties");
                } else {
                    observedExceptions.add(relative);
                }
            }
        }

        for (String registered : exceptions.stringPropertyNames()) {
            if (!registered.startsWith("#") && !observedExceptions.contains(registered)
                    && Files.exists(root.resolve(registered))) {
                int lines = Files.readAllLines(root.resolve(registered), StandardCharsets.UTF_8).size();
                if (lines <= 500) {
                    violations.add(registered + " is registered as an exception but now has " + lines + " lines");
                }
            }
        }
        if (!violations.isEmpty()) {
            fail(String.join(System.lineSeparator(), violations));
        }
    }

    @Test
    void forbiddenProjectPackagesDoNotExist() throws IOException {
        List<String> violations = new ArrayList<>();
        for (Path source : mainJavaFiles(projectRoot())) {
            String relative = normalize(projectRoot().relativize(source));
            if (relative.matches(".*\\/(persistent|platform|common)\\/.*")) {
                violations.add(relative);
            }
            String text = Files.readString(source, StandardCharsets.UTF_8);
            if (text.matches("(?s).*import\\s+" + Pattern.quote(BASE_PACKAGE)
                    + "\\.(persistent|platform|common)\\..*")) {
                violations.add(relative + " imports a forbidden project package");
            }
        }
        assertTrue(violations.isEmpty(), String.join(System.lineSeparator(), violations));
    }

    @Test
    void domainStaysFrameworkFree() throws IOException {
        List<String> violations = new ArrayList<>();
        Pattern forbidden = Pattern.compile("(?m)^import\\s+(org\\.springframework|org\\.mybatis|com\\.baomidou|"
                + "jakarta\\.persistence|javax\\.persistence|io\\.github\\.lnyocly\\.zhiying\\.(api|cases|trigger|infrastructure))\\.");
        for (Path source : moduleJavaFiles(projectRoot(), "zhiying-backend-domain")) {
            String text = Files.readString(source, StandardCharsets.UTF_8);
            if (forbidden.matcher(text).find()) {
                violations.add(normalize(projectRoot().relativize(source)));
            }
        }
        assertTrue(violations.isEmpty(), String.join(System.lineSeparator(), violations));
    }

    @Test
    void caseAndTriggerDoNotBypassInfrastructure() throws IOException {
        List<String> violations = new ArrayList<>();
        Pattern infrastructure = Pattern.compile("(?m)^import\\s+" + Pattern.quote(BASE_PACKAGE)
                + "\\.(infrastructure|persistent|platform|common)\\.");
        Pattern databaseArtifact = Pattern.compile("(?m)^import\\s+" + Pattern.quote(BASE_PACKAGE)
                + "\\..*\\.(dao|dao\\.po)\\.");
        Pattern triggerDomain = Pattern.compile("(?m)^import\\s+" + Pattern.quote(BASE_PACKAGE) + "\\.domain\\.");
        for (String module : List.of("zhiying-backend-case", "zhiying-backend-trigger")) {
            for (Path source : moduleJavaFiles(projectRoot(), module)) {
                String text = Files.readString(source, StandardCharsets.UTF_8);
                if (infrastructure.matcher(text).find() || databaseArtifact.matcher(text).find()
                        || (module.endsWith("trigger") && triggerDomain.matcher(text).find())) {
                    violations.add(normalize(projectRoot().relativize(source)));
                }
            }
        }
        assertTrue(violations.isEmpty(), String.join(System.lineSeparator(), violations));
    }

    @Test
    void mavenModulesFollowSkillDependencyDirection() throws Exception {
        Map<String, Set<String>> allowed = new LinkedHashMap<>();
        allowed.put("zhiying-backend-types", Set.of());
        allowed.put("zhiying-backend-domain", Set.of("zhiying-backend-types"));
        allowed.put("zhiying-backend-infrastructure", Set.of("zhiying-backend-types", "zhiying-backend-domain"));
        allowed.put("zhiying-backend-api", Set.of("zhiying-backend-types"));
        allowed.put("zhiying-backend-case", Set.of("zhiying-backend-api", "zhiying-backend-domain"));
        allowed.put("zhiying-backend-trigger", Set.of("zhiying-backend-api", "zhiying-backend-case"));
        allowed.put("zhiying-backend-app", Set.copyOf(MODULES.subList(0, MODULES.size() - 1)));

        List<String> violations = new ArrayList<>();
        Path root = projectRoot();
        for (String module : MODULES) {
            String pom = Files.readString(root.resolve(module).resolve("pom.xml"), StandardCharsets.UTF_8);
            Matcher matcher = INTERNAL_DEPENDENCY.matcher(pom);
            while (matcher.find()) {
                String dependency = matcher.group(1).trim();
                if (!allowed.get(module).contains(dependency)) {
                    violations.add(module + " -> " + dependency);
                }
            }
        }
        assertTrue(violations.isEmpty(), String.join(System.lineSeparator(), violations));
    }

    private static List<Path> mainJavaFiles(Path root) throws IOException {
        List<Path> files = new ArrayList<>();
        for (String module : MODULES) {
            files.addAll(moduleJavaFiles(root, module));
        }
        return files;
    }

    private static List<Path> moduleJavaFiles(Path root, String module) throws IOException {
        Path sourceRoot = root.resolve(module).resolve("src/main/java");
        if (!Files.isDirectory(sourceRoot)) {
            return List.of();
        }
        try (var stream = Files.walk(sourceRoot)) {
            return stream.filter(path -> path.toString().endsWith(".java")).toList();
        }
    }

    private static Properties loadSizeExceptions(Path root) throws IOException {
        Properties properties = new Properties();
        Path file = root.resolve("architecture/source-size-exceptions.properties");
        if (Files.exists(file)) {
            try (var reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
                properties.load(reader);
            }
        }
        return properties;
    }

    private static Path projectRoot() {
        Path current = Path.of(System.getProperty("user.dir")).toAbsolutePath().normalize();
        while (current != null) {
            if (Files.isRegularFile(current.resolve("pom.xml"))
                    && Files.isDirectory(current.resolve("zhiying-backend-domain"))) {
                return current;
            }
            current = current.getParent();
        }
        throw new IllegalStateException("Cannot locate zhiying-backend Maven root");
    }

    private static String normalize(Path path) {
        return path.toString().replace('\\', '/');
    }
}

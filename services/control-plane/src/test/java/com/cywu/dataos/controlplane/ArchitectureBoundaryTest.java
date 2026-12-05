package com.cywu.dataos.controlplane;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * 架构边界测试：将原 docs/agents/architecture.md 与 docs/agents/services.md 中
 * 可机制化校验的边界沉淀为自动单测，避免靠非结构化文档口头约束。
 */
class ArchitectureBoundaryTest {

    private static final Path MAIN_JAVA = Path.of("src/main/java/com/cywu/dataos/controlplane");

    @Test
    void controlPlaneMustRemainIsolatedFromMpiDomainAndTables() throws IOException {
        Pattern forbidden = Pattern.compile(
                "com\\.cywu\\.dataos\\.mpi|\\bmpi_person\\b|\\bmpi_source_identity\\b|\\bmpi_candidate_pair\\b");
        for (Path file : javaSources(MAIN_JAVA)) {
            String source = Files.readString(file);
            assertFalse(
                    forbidden.matcher(source).find(),
                    () -> file + " 不得引入 MPI 域类或直连 MPI 数据表（由 services/mpi-service 独占持有）");
        }
    }

    @Test
    void runtimeConfigurationValidatorMustNotBeReferencedByExecutorAdapters() throws IOException {
        Path executorDir = MAIN_JAVA.resolve("executor");
        for (Path file : javaSources(executorDir)) {
            String source = Files.readString(file);
            assertFalse(
                    source.contains("RuntimeConfigurationValidator"),
                    () -> file + " 不得引用 RuntimeConfigurationValidator（执行器就绪判定归各 adapter 自答）");
        }
    }

    @Test
    void governanceAndQualityRepositoriesRemainSplitByAggregate() throws IOException {
        assertSingleAggregateTable(
                MAIN_JAVA.resolve("governance/IssueRepository.java"),
                "governance_issues",
                Set.of("quality_rule_runs", "governance_notifications"));
        assertSingleAggregateTable(
                MAIN_JAVA.resolve("quality/QualityRunRepository.java"),
                "quality_rule_runs",
                Set.of("governance_issues", "governance_notifications"));
        assertSingleAggregateTable(
                MAIN_JAVA.resolve("governance/NotificationOutboxRepository.java"),
                "governance_notifications",
                Set.of("governance_issues", "quality_rule_runs"));
    }

    @Test
    void runtimeReadinessStaysWithExecutorAdapters() throws IOException {
        // RuntimeConfigurationValidator 只是运维启动清单；「是否配置好」的运行时判定归执行器 adapter 自答。
        String validator = Files.readString(MAIN_JAVA.resolve("system/RuntimeConfigurationValidator.java"));
        for (String forbidden : List.of("readinessEndpoint", "configured(", "ExecutorAdapter", "AdapterHttp")) {
            assertFalse(
                    validator.contains(forbidden),
                    () -> "RuntimeConfigurationValidator 不得吸收执行器的运行时就绪判定：" + forbidden);
        }
        String executor = Files.readString(MAIN_JAVA.resolve("quality/QualityRuleExecutor.java"));
        assertTrue(
                executor.contains("boolean configured()") && executor.contains("readinessEndpoint()"),
                "执行器必须自答是否配置好（configured / readinessEndpoint），消费方按名询问");
    }

    @Test
    void neutralStatusAndSafeMessageNormalizationKeepSingleOwners() throws IOException {
        assertTrue(
                Files.readString(MAIN_JAVA.resolve("run/RunStatus.java")).contains("normalize("),
                "厂商状态的中性归一必须留在 RunStatus.normalize");
        assertTrue(
                Files.readString(MAIN_JAVA.resolve("run/RunStatus.java")).contains("sanitized("),
                "对外安全的运行状态必须经 RunStatus.sanitized");
        assertTrue(
                Files.readString(MAIN_JAVA.resolve("api/ErrorMessages.java")).contains("safe("),
                "对外错误消息的唯一实现是 ErrorMessages.safe");
    }

    @Test
    void adapterHttpMustPinHttp11ForPlaintextPythonRuntimes() throws IOException {
        String adapterHttp = Files.readString(MAIN_JAVA.resolve("executor/AdapterHttp.java"));
        assertTrue(
                adapterHttp.contains("HttpClient.Version.HTTP_1_1"),
                "AdapterHttp 必须显式固定 HTTP_1_1，防止 JDK HttpClient h2c 升级导致 Python/Uvicorn 丢 body");
    }

    @Test
    void jobConfigTreeRemainsSoleOwnerOfRecursiveCredentialExpansion() throws IOException {
        Path treeFile = MAIN_JAVA.resolve("job/JobConfigTree.java");
        String treeSrc = Files.readString(treeFile);
        assertTrue(treeSrc.contains("resolveCredentials("), "JobConfigTree 必须持有 resolveCredentials");
        assertTrue(treeSrc.contains("containsSecretKey("), "JobConfigTree 必须持有 containsSecretKey");
        assertTrue(treeSrc.contains("containsPlugin("), "JobConfigTree 必须持有 containsPlugin");
        assertTrue(treeSrc.contains("interpolate("), "JobConfigTree 必须持有 interpolate");

        for (Path dir : List.of(MAIN_JAVA.resolve("job"), MAIN_JAVA.resolve("executor"))) {
            for (Path file : javaSources(dir)) {
                if (file.equals(treeFile)) continue;
                String src = Files.readString(file);
                assertFalse(
                        src.contains("credentialResolver.resolve(") || src.contains("resolver.resolve("),
                        () -> file + " 不得自行解析作业树中的 credentialRef，必须经 JobConfigTree.resolveCredentials");
            }
        }
    }

    @Test
    void externalRunLifecycleRemainsSoleOwnerOfSubmissionStateMachine() throws IOException {
        Path lifecycle = MAIN_JAVA.resolve("run/ExternalRunLifecycle.java");
        assertTrue(Files.exists(lifecycle), "外部运行状态机必须由 run/ExternalRunLifecycle 持有");
        String source = Files.readString(lifecycle);
        assertTrue(source.contains("StaleSubmissionPolicy"), "ExternalRunLifecycle 必须显式接入 StaleSubmissionPolicy");
        assertTrue(source.contains("RunPolicy"), "ExternalRunLifecycle 必须显式接入 RunPolicy");
    }

    private static void assertSingleAggregateTable(Path file, String ownedTable, Set<String> otherTables)
            throws IOException {
        assertTrue(Files.exists(file), () -> "缺少聚合仓储：" + file);
        String source = Files.readString(file);
        assertTrue(source.contains(ownedTable), () -> file + " 应操作聚合表 " + ownedTable);
        for (String other : otherTables) {
            assertFalse(
                    source.contains(other),
                    () -> file + " 不得跨聚合直接访问 " + other + "（保持聚合仓储拆分）");
        }
    }

    private static List<Path> javaSources(Path dir) throws IOException {
        try (Stream<Path> stream = Files.walk(dir)) {
            return stream.filter(p -> p.toString().endsWith(".java")).sorted().collect(Collectors.toList());
        }
    }
}

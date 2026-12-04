import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, RefreshControl } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { format, parseISO } from "date-fns";
import { fetchTasks } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { OpsTask, TaskStatus } from "../types";
import type { TasksStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius, severityColors } from "../theme";

type Nav = NativeStackNavigationProp<TasksStackParamList, "TasksList">;

const STATUS_FILTERS: (TaskStatus | "ALL")[] = ["ALL", "OPEN", "IN_PROGRESS", "BLOCKED", "DONE"];

const STATUS_COLORS: Record<TaskStatus, { fg: string; bg: string }> = {
  OPEN: { fg: colors.muted, bg: "#EEF0F2" },
  IN_PROGRESS: { fg: colors.info, bg: colors.infoBg },
  BLOCKED: { fg: colors.warning, bg: colors.warningBg },
  DONE: { fg: colors.success, bg: colors.successBg },
  CANCELLED: { fg: colors.muted, bg: "#EEF0F2" },
};

export default function TasksScreen() {
  const navigation = useNavigation<Nav>();
  const { user } = useAuth();
  const canManage = !!user && ["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"].includes(user.role);
  const [tasks, setTasks] = useState<OpsTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TaskStatus | "ALL">("ALL");

  const load = useCallback(async (f: TaskStatus | "ALL") => {
    try {
      const data = await fetchTasks(f === "ALL" ? {} : { status: f });
      setTasks(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load tasks");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(filter);
    }, [load, filter])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load(filter);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tasks</Text>
        {canManage && (
          <Pressable style={styles.newButton} onPress={() => navigation.navigate("CreateTask")}>
            <Text style={styles.newButtonText}>+ New task</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        data={STATUS_FILTERS}
        keyExtractor={(s) => s}
        renderItem={({ item }) => (
          <Pressable
            style={[styles.filterChip, filter === item && styles.filterChipActive]}
            onPress={() => {
              setFilter(item);
              setLoading(true);
            }}
          >
            <Text style={[styles.filterChipText, filter === item && styles.filterChipTextActive]}>
              {item === "ALL" ? "All" : item.replace(/_/g, " ")}
            </Text>
          </Pressable>
        )}
      />

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : tasks.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No tasks here.</Text>
        </View>
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => {
            const st = STATUS_COLORS[item.status];
            const pr = severityColors[item.priority] ?? { fg: colors.muted, bg: "#EEF0F2" };
            return (
              <Pressable style={styles.card} onPress={() => navigation.navigate("TaskDetail", { taskId: item.id })}>
                <View style={styles.cardTop}>
                  <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                  <View style={[styles.badge, { backgroundColor: pr.bg }]}>
                    <Text style={[styles.badgeText, { color: pr.fg }]}>{item.priority}</Text>
                  </View>
                </View>
                <View style={styles.cardBottom}>
                  <View style={[styles.badge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.badgeText, { color: st.fg }]}>{item.status.replace(/_/g, " ")}</Text>
                  </View>
                  {item.deadline && <Text style={styles.deadline}>Due {format(parseISO(item.deadline), "d MMM")}</Text>}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
  newButton: { backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg },
  newButtonText: { color: colors.primaryText, fontSize: 13, fontWeight: "600" },
  filterRow: { flexGrow: 0, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.surface },
  filterChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, marginRight: spacing.sm },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterChipText: { fontSize: 13, color: colors.text },
  filterChipTextActive: { color: colors.primaryText, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  title: { fontSize: 15, fontWeight: "700", color: colors.text, flex: 1, marginRight: spacing.sm },
  cardBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.sm },
  deadline: { fontSize: 12, color: colors.muted },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  badgeText: { fontSize: 11, fontWeight: "700" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

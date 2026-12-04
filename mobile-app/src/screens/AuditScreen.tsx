import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, RefreshControl } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import { fetchAuditLogs } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { AuditLogEntry } from "../types";
import { colors, spacing, radius } from "../theme";

export default function AuditScreen() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchAuditLogs({ limit: 50 });
      setLogs(res.items);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the audit log");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Audit log</Text>
        <Text style={styles.headerSubtitle}>Append-only record of operational activity</Text>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : logs.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No activity recorded yet.</Text>
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(l) => String(l.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <Text style={styles.action}>{item.action}</Text>
                <Text style={styles.date}>{format(parseISO(item.at), "d MMM, h:mm a")}</Text>
              </View>
              <Text style={styles.actor}>{item.actor_name ?? "System"} · {item.entity}{item.entity_id ? ` #${item.entity_id.slice(0, 8)}` : ""}</Text>
              {item.reason && <Text style={styles.reason}>{item.reason}</Text>}
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
  headerSubtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  action: { fontSize: 13, fontWeight: "700", color: colors.text },
  date: { fontSize: 11, color: colors.muted },
  actor: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  reason: { fontSize: 12, color: colors.text, marginTop: spacing.xs, fontStyle: "italic" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

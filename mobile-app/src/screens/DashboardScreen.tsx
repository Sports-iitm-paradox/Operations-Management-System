import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, Pressable } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { fetchDashboardSummary, fetchSessionsWithoutPoc, fetchEscalations, acknowledgeEscalation } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { DashboardSummary, Escalation } from "../types";
import { colors, spacing, radius, severityColors } from "../theme";
import { format, parseISO } from "date-fns";

function StatCard({ label, value, tone }: { label: string; value: string | number; tone?: "warn" | "critical" }) {
  const color = tone === "critical" ? colors.critical : tone === "warn" ? colors.warning : colors.text;
  return (
    <View style={styles.statCard}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function DashboardScreen() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [sessionsNoPoc, setSessionsNoPoc] = useState<{ event_name: string; stage: string; starts_at: string }[]>([]);
  const [escalations, setEscalations] = useState<Escalation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, noPoc, esc] = await Promise.all([fetchDashboardSummary(), fetchSessionsWithoutPoc(), fetchEscalations()]);
      setSummary(s);
      setSessionsNoPoc(noPoc);
      setEscalations(esc.filter((e) => !e.acknowledged_by));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the dashboard");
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

  const onAck = async (escalationId: string) => {
    try {
      await acknowledgeEscalation(escalationId);
      setEscalations((prev) => prev.filter((e) => e.id !== escalationId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not acknowledge");
    }
  };

  if (loading || !summary) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      <Text style={styles.headerTitle}>Department dashboard</Text>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <View style={styles.statGrid}>
        <StatCard label="Sessions today" value={summary.sessions_today} />
        <StatCard label="Duties scheduled" value={summary.duties_scheduled} />
        <StatCard label="Checked in" value={summary.duties_checked_in} />
        <StatCard label="Missing check-in" value={summary.duties_missing_checkin} tone={summary.duties_missing_checkin > 0 ? "warn" : undefined} />
        <StatCard label="Sessions without POC" value={summary.sessions_without_poc} tone={summary.sessions_without_poc > 0 ? "critical" : undefined} />
        <StatCard label="Overdue issues" value={summary.overdue_issues} tone={summary.overdue_issues > 0 ? "critical" : undefined} />
      </View>

      <Text style={styles.sectionLabel}>Open issues by severity</Text>
      <View style={styles.severityRow}>
        {Object.entries(summary.open_issues_by_severity ?? {}).map(([sev, count]) => {
          const c = severityColors[sev] ?? { fg: colors.muted, bg: "#EEF0F2" };
          return (
            <View key={sev} style={[styles.sevChip, { backgroundColor: c.bg }]}>
              <Text style={[styles.sevChipValue, { color: c.fg }]}>{count}</Text>
              <Text style={[styles.sevChipLabel, { color: c.fg }]}>{sev}</Text>
            </View>
          );
        })}
      </View>

      {escalations.length > 0 && (
        <>
          <Text style={styles.sectionLabel}>Unacknowledged escalations</Text>
          {escalations.map((e) => (
            <View key={e.id} style={styles.escalationCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.escalationTitle}>{e.issue_ref} · {e.title}</Text>
                <Text style={styles.escalationMeta}>{e.kind} SLA missed · {e.severity}</Text>
              </View>
              <Pressable style={styles.ackButton} onPress={() => onAck(e.id)}>
                <Text style={styles.ackButtonText}>Acknowledge</Text>
              </Pressable>
            </View>
          ))}
        </>
      )}

      {sessionsNoPoc.length > 0 && (
        <>
          <Text style={styles.sectionLabel}>Sessions without a POC</Text>
          {sessionsNoPoc.map((s, idx) => (
            <View key={idx} style={styles.noPocCard}>
              <Text style={styles.noPocEvent}>{s.event_name}</Text>
              <Text style={styles.noPocMeta}>{s.stage} · {format(parseISO(s.starts_at), "d MMM, h:mm a")}</Text>
            </View>
          ))}
        </>
      )}

      {summary.median_resolution_minutes != null && (
        <Text style={styles.footerNote}>
          Median issue resolution time: {Math.round(summary.median_resolution_minutes)} minutes
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  headerTitle: { fontSize: 20, fontWeight: "700", color: colors.text, marginBottom: spacing.lg },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  statCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, width: "48%" },
  statValue: { fontSize: 24, fontWeight: "700" },
  statLabel: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.xl, marginBottom: spacing.sm },
  severityRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  sevChip: { borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: "center", minWidth: 70 },
  sevChipValue: { fontSize: 18, fontWeight: "700" },
  sevChipLabel: { fontSize: 11, fontWeight: "600", marginTop: 2 },
  escalationCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.criticalBg, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  escalationTitle: { fontSize: 13, fontWeight: "600", color: colors.text },
  escalationMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  ackButton: { backgroundColor: colors.surface, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderWidth: 1, borderColor: colors.critical },
  ackButtonText: { color: colors.critical, fontSize: 12, fontWeight: "600" },
  noPocCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  noPocEvent: { fontSize: 14, fontWeight: "600", color: colors.text },
  noPocMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  footerNote: { fontSize: 12, color: colors.muted, marginTop: spacing.xl, textAlign: "center" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

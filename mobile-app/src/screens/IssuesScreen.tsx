import React, { useCallback, useState } from "react";
import { View, Text, FlatList, StyleSheet, Pressable, RefreshControl, ActivityIndicator } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { format, parseISO } from "date-fns";
import { fetchIssues } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { Issue } from "../types";
import type { IssuesStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius, severityColors, statusColors } from "../theme";

type Nav = NativeStackNavigationProp<IssuesStackParamList, "IssuesList">;

const FILTERS = ["All", "Open", "Mine"] as const;

function Badge({ text, fg, bg }: { text: string; fg: string; bg: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{text.replace(/_/g, " ")}</Text>
    </View>
  );
}

export default function IssuesScreen() {
  const navigation = useNavigation<Nav>();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<typeof FILTERS[number]>("Open");

  const load = useCallback(async (f: typeof FILTERS[number]) => {
    try {
      const status = f === "Open" ? undefined : undefined; // server already scopes "mine" per role
      const res = await fetchIssues({ status });
      setIssues(f === "Open" ? res.items.filter((i) => !["CLOSED", "VERIFIED"].includes(i.status)) : res.items);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load issues");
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
      <View style={styles.filterRow}>
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            style={[styles.filterChip, filter === f && styles.filterChipActive]}
            onPress={() => {
              setFilter(f);
              setLoading(true);
            }}
          >
            <Text style={[styles.filterChipText, filter === f && styles.filterChipTextActive]}>{f}</Text>
          </Pressable>
        ))}
        <Pressable style={styles.newButton} onPress={() => navigation.navigate("CreateIssue")}>
          <Text style={styles.newButtonText}>+ Report</Text>
        </Pressable>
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
      ) : issues.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No issues here.</Text>
        </View>
      ) : (
        <FlatList
          data={issues}
          keyExtractor={(i) => i.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => {
            const sev = severityColors[item.severity] ?? { fg: colors.muted, bg: "#EEF0F2" };
            const st = statusColors[item.status] ?? { fg: colors.muted, bg: "#EEF0F2" };
            return (
              <Pressable style={styles.card} onPress={() => navigation.navigate("IssueDetail", { issueId: item.id })}>
                <View style={styles.cardTop}>
                  <Text style={styles.ref}>{item.ref}</Text>
                  <Badge text={item.severity} fg={sev.fg} bg={sev.bg} />
                </View>
                <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
                <View style={styles.cardBottom}>
                  <Badge text={item.status} fg={st.fg} bg={st.bg} />
                  <Text style={styles.date}>{format(parseISO(item.created_at), "d MMM, h:mm a")}</Text>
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
  filterRow: { flexDirection: "row", alignItems: "center", padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterChipText: { fontSize: 13, color: colors.text },
  filterChipTextActive: { color: colors.primaryText, fontWeight: "600" },
  newButton: { marginLeft: "auto", backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg },
  newButtonText: { color: colors.primaryText, fontSize: 13, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ref: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  title: { fontSize: 15, fontWeight: "600", color: colors.text, marginTop: spacing.xs },
  cardBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.sm },
  date: { fontSize: 12, color: colors.muted },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  badgeText: { fontSize: 11, fontWeight: "700" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

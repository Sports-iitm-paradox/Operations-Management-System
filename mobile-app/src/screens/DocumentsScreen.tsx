import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, RefreshControl } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchDocuments } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { DocumentKind, OpsDocument } from "../types";
import type { DocumentsStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius } from "../theme";

type Nav = NativeStackNavigationProp<DocumentsStackParamList, "DocumentsList">;

const KIND_FILTERS: (DocumentKind | "ALL")[] = ["ALL", "RULEBOOK", "FAQ", "GUIDELINE", "DESCRIPTION", "WEBSITE_CONTENT", "OPERATIONAL", "OTHER"];

const STATUS_COLORS: Record<string, { fg: string; bg: string }> = {
  DRAFT: { fg: colors.muted, bg: "#EEF0F2" },
  PUBLISHED: { fg: colors.success, bg: colors.successBg },
  ARCHIVED: { fg: colors.muted, bg: "#EEF0F2" },
};

export default function DocumentsScreen() {
  const navigation = useNavigation<Nav>();
  const { user } = useAuth();
  const canWrite = !!user && ["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"].includes(user.role);
  const [documents, setDocuments] = useState<OpsDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<DocumentKind | "ALL">("ALL");

  const load = useCallback(async (f: DocumentKind | "ALL") => {
    try {
      const data = await fetchDocuments(f === "ALL" ? {} : { kind: f });
      setDocuments(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load documents");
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
        <Text style={styles.headerTitle}>Documents</Text>
        {canWrite && (
          <Pressable style={styles.newButton} onPress={() => navigation.navigate("CreateDocument")}>
            <Text style={styles.newButtonText}>+ New</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        data={KIND_FILTERS}
        keyExtractor={(k) => k}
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
      ) : documents.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No documents here.</Text>
        </View>
      ) : (
        <FlatList
          data={documents}
          keyExtractor={(d) => d.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => {
            const st = STATUS_COLORS[item.status] ?? { fg: colors.muted, bg: "#EEF0F2" };
            return (
              <Pressable style={styles.card} onPress={() => navigation.navigate("DocumentDetail", { documentId: item.id })}>
                <Text style={styles.title}>{item.title}</Text>
                <View style={styles.cardBottom}>
                  <View style={styles.kindBadge}>
                    <Text style={styles.kindBadgeText}>{item.kind.replace(/_/g, " ")}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.badgeText, { color: st.fg }]}>{item.status}</Text>
                  </View>
                  <Text style={styles.version}>v{item.version}</Text>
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
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  cardBottom: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  kindBadge: { backgroundColor: "#EEF0F2", borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  kindBadgeText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  badgeText: { fontSize: 11, fontWeight: "700" },
  version: { fontSize: 11, color: colors.muted, marginLeft: "auto" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

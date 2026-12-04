import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, RefreshControl, TextInput, Alert } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { fetchVerticals, createVertical, fetchUsers } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { User, Vertical } from "../types";
import { colors, spacing, radius } from "../theme";

export default function VerticalsScreen() {
  const { user: me } = useAuth();
  const canManage = me?.role === "CORE" || me?.role === "DEPUTY_CORE";
  const [verticals, setVerticals] = useState<Vertical[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [v, u] = await Promise.all([fetchVerticals(), fetchUsers()]);
      setVerticals(v);
      setUsers(u);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load verticals");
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

  const leadName = (id: string | null) => (id ? users.find((u) => u.id === id)?.name ?? id : null);

  const onCreate = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await createVertical({ name: name.trim(), description: description.trim() || undefined });
      setName("");
      setDescription("");
      setShowCreate(false);
      await load();
    } catch (e) {
      Alert.alert("Could not create vertical", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Verticals</Text>
        {canManage && (
          <Pressable onPress={() => setShowCreate((v) => !v)}>
            <Text style={styles.addLink}>{showCreate ? "Cancel" : "+ New"}</Text>
          </Pressable>
        )}
      </View>

      {showCreate && (
        <View style={styles.createBox}>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Vertical name" placeholderTextColor={colors.muted} />
          <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="Description (optional)" placeholderTextColor={colors.muted} />
          <Pressable style={[styles.createButton, busy && styles.createButtonDisabled]} disabled={busy} onPress={onCreate}>
            {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.createButtonText}>Create vertical</Text>}
          </Pressable>
        </View>
      )}

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : verticals.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No verticals yet.</Text>
        </View>
      ) : (
        <FlatList
          data={verticals}
          keyExtractor={(v) => v.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.name}>{item.name}</Text>
              {item.description && <Text style={styles.description}>{item.description}</Text>}
              {leadName(item.lead_user_id) && <Text style={styles.lead}>Lead: {leadName(item.lead_user_id)}</Text>}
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
  addLink: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  createBox: { backgroundColor: colors.surface, margin: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm + 2, fontSize: 14, color: colors.text, backgroundColor: colors.background },
  createButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.sm + 2, alignItems: "center", marginTop: spacing.xs },
  createButtonDisabled: { opacity: 0.6 },
  createButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.muted, fontSize: 14 },
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  name: { fontSize: 15, fontWeight: "700", color: colors.text },
  description: { fontSize: 13, color: colors.muted, marginTop: spacing.xs },
  lead: { fontSize: 12, color: colors.muted, marginTop: spacing.sm },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

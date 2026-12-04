import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, RefreshControl, TextInput, Alert } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fetchUsers, fetchWorkloadReport, setUserRole, deactivateUser, activateUser, resetUserPassword } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { MoreStackParamList } from "../navigation/RootNavigator";
import type { Role, User, WorkloadRow } from "../types";
import { colors, spacing, radius } from "../theme";

type Nav = NativeStackNavigationProp<MoreStackParamList, "Team">;

const ROLE_LABELS: Record<Role, string> = {
  CORE: "Core",
  DEPUTY_CORE: "Deputy Core",
  SUPER_COORDINATOR: "Super Coordinator",
  COORDINATOR: "Coordinator",
  VOLUNTEER: "Volunteer",
};
const ALL_ROLES: Role[] = ["VOLUNTEER", "COORDINATOR", "SUPER_COORDINATOR", "DEPUTY_CORE", "CORE"];
const RANK: Record<Role, number> = { VOLUNTEER: 0, COORDINATOR: 1, SUPER_COORDINATOR: 2, DEPUTY_CORE: 3, CORE: 4 };

type PanelKind = "role" | "password" | null;

export default function TeamScreen() {
  const { user: me } = useAuth();
  const canManageUsers = me?.role === "CORE" || me?.role === "DEPUTY_CORE";

  const [users, setUsers] = useState<User[]>([]);
  const [workload, setWorkload] = useState<Record<string, WorkloadRow>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");

  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<PanelKind>(null);
  const [newRole, setNewRole] = useState<Role>("VOLUNTEER");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const navigation = useNavigation<Nav>();

  const load = useCallback(async () => {
    try {
      const [userList, workloadRows] = await Promise.all([fetchUsers(), fetchWorkloadReport()]);
      setUsers(userList);
      setWorkload(Object.fromEntries(workloadRows.map((w) => [w.user_id, w])));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the team");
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

  // Mirrors security.py `manageable()`: no self-management, and only CORE
  // may manage someone at or above their own rank.
  const canManage = (target: User) => {
    if (!me || !canManageUsers) return false;
    if (target.id === me.id) return false;
    if (me.role !== "CORE" && RANK[target.role] >= RANK[me.role]) return false;
    return true;
  };

  const closePanel = () => {
    setActiveUserId(null);
    setActivePanel(null);
    setNewPassword("");
  };

  const onToggleActive = async (target: User) => {
    setBusy(true);
    try {
      if (target.active) {
        await deactivateUser(target.id);
      } else {
        await activateUser(target.id);
      }
      await load();
    } catch (e) {
      Alert.alert("Could not update", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onConfirmRole = async () => {
    if (!activeUserId) return;
    setBusy(true);
    try {
      await setUserRole(activeUserId, newRole);
      closePanel();
      await load();
    } catch (e) {
      Alert.alert("Could not change role", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onConfirmPassword = async () => {
    if (!activeUserId || newPassword.length < 12) {
      Alert.alert("Password too short", "Use at least 12 characters.");
      return;
    }
    setBusy(true);
    try {
      await resetUserPassword(activeUserId, newPassword);
      closePanel();
      await load();
      Alert.alert("Password set", "Share the new temporary password with this person securely.");
    } catch (e) {
      Alert.alert("Could not set password", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const filtered = roleFilter === "ALL" ? users : users.filter((u) => u.role === roleFilter);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Team</Text>
        {canManageUsers && (
          <Pressable style={styles.newButton} onPress={() => navigation.navigate("CreateUser")}>
            <Text style={styles.newButtonText}>+ Add member</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        data={["ALL", ...ALL_ROLES] as (Role | "ALL")[]}
        keyExtractor={(r) => r}
        renderItem={({ item }) => (
          <Pressable
            style={[styles.filterChip, roleFilter === item && styles.filterChipActive]}
            onPress={() => setRoleFilter(item)}
          >
            <Text style={[styles.filterChipText, roleFilter === item && styles.filterChipTextActive]}>
              {item === "ALL" ? "All" : ROLE_LABELS[item]}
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
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(u) => u.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          renderItem={({ item }) => {
            const w = workload[item.id];
            const manageable = canManage(item);
            const isActivePanelUser = activeUserId === item.id;
            return (
              <View style={[styles.card, !item.active && styles.cardInactive]}>
                <View style={styles.cardHeader}>
                  <Text style={styles.name}>{item.name}</Text>
                  <View style={styles.roleBadge}>
                    <Text style={styles.roleBadgeText}>{ROLE_LABELS[item.role]}</Text>
                  </View>
                </View>
                <Text style={styles.email}>{item.email}</Text>
                {!item.active && <Text style={styles.inactiveLabel}>Inactive</Text>}
                {w && (
                  <Text style={styles.workload}>
                    {w.POC + w.BACKUP + w.COORDINATOR} duties · {w.hours}h scheduled
                  </Text>
                )}

                {manageable && (
                  <View style={styles.actionRow}>
                    <Pressable
                      style={styles.smallAction}
                      onPress={() => {
                        setActiveUserId(item.id);
                        setActivePanel("role");
                        setNewRole(item.role);
                      }}
                    >
                      <Text style={styles.smallActionText}>Change role</Text>
                    </Pressable>
                    <Pressable
                      style={styles.smallAction}
                      onPress={() => {
                        setActiveUserId(item.id);
                        setActivePanel("password");
                      }}
                    >
                      <Text style={styles.smallActionText}>Reset password</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.smallAction, item.active && styles.smallActionDanger]}
                      disabled={busy}
                      onPress={() => onToggleActive(item)}
                    >
                      <Text style={item.active ? styles.smallActionDangerText : styles.smallActionText}>
                        {item.active ? "Deactivate" : "Activate"}
                      </Text>
                    </Pressable>
                  </View>
                )}

                {isActivePanelUser && activePanel === "role" && (
                  <View style={styles.panel}>
                    <Text style={styles.fieldLabel}>New role</Text>
                    <View style={styles.roleRow}>
                      {(me?.role === "CORE" ? ALL_ROLES : ALL_ROLES.filter((r) => RANK[r] < RANK[me?.role ?? "VOLUNTEER"])).map((r) => (
                        <Pressable key={r} style={[styles.roleChip, newRole === r && styles.roleChipActive]} onPress={() => setNewRole(r)}>
                          <Text style={[styles.roleChipText, newRole === r && styles.roleChipTextActive]}>{ROLE_LABELS[r]}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={styles.panelButtons}>
                      <Pressable style={styles.confirmButton} disabled={busy} onPress={onConfirmRole}>
                        <Text style={styles.confirmButtonText}>Save role</Text>
                      </Pressable>
                      <Pressable style={styles.dismissButton} onPress={closePanel}>
                        <Text style={styles.dismissButtonText}>Dismiss</Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                {isActivePanelUser && activePanel === "password" && (
                  <View style={styles.panel}>
                    <Text style={styles.fieldLabel}>New temporary password (min 12 characters)</Text>
                    <TextInput
                      style={styles.input}
                      value={newPassword}
                      onChangeText={setNewPassword}
                      placeholder="At least 12 characters"
                      placeholderTextColor={colors.muted}
                      secureTextEntry
                    />
                    <View style={styles.panelButtons}>
                      <Pressable style={styles.confirmButton} disabled={busy || newPassword.length < 12} onPress={onConfirmPassword}>
                        <Text style={styles.confirmButtonText}>Set password</Text>
                      </Pressable>
                      <Pressable style={styles.dismissButton} onPress={closePanel}>
                        <Text style={styles.dismissButtonText}>Dismiss</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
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
  list: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardInactive: { opacity: 0.7 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  name: { fontSize: 15, fontWeight: "700", color: colors.text, flex: 1 },
  email: { fontSize: 13, color: colors.muted, marginTop: 2 },
  roleBadge: { backgroundColor: "#EEF0F2", borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  roleBadgeText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  inactiveLabel: { fontSize: 12, color: colors.critical, marginTop: spacing.xs, fontWeight: "600" },
  workload: { fontSize: 12, color: colors.muted, marginTop: spacing.sm },
  actionRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md, flexWrap: "wrap" },
  smallAction: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs + 2, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.primary },
  smallActionText: { fontSize: 12, color: colors.primary, fontWeight: "600" },
  smallActionDanger: { borderColor: colors.critical },
  smallActionDangerText: { fontSize: 12, color: colors.critical, fontWeight: "600" },
  panel: { marginTop: spacing.md, backgroundColor: colors.background, borderRadius: radius.md, padding: spacing.md },
  panelButtons: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  confirmButton: { backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  confirmButtonText: { color: colors.primaryText, fontSize: 13, fontWeight: "600" },
  dismissButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  dismissButtonText: { color: colors.muted, fontSize: 13 },
  fieldLabel: { fontSize: 12, color: colors.muted, marginBottom: spacing.xs },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm + 2, fontSize: 14, color: colors.text, backgroundColor: colors.surface },
  roleRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  roleChip: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  roleChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  roleChipText: { fontSize: 12, color: colors.text },
  roleChipTextActive: { color: colors.primaryText, fontWeight: "600" },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

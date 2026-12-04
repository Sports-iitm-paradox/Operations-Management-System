import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, TextInput } from "react-native";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import { fetchUsers, fetchSessionCoverage, fetchDuties, assignDuty, cancelDuty, reassignDuty, correctAttendance } from "../api/endpoints";
import { ApiError } from "../api/client";
import type { Duty, DutyKind, User } from "../types";
import type { ManagementStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius, statusColors } from "../theme";

type AssignRoute = RouteProp<ManagementStackParamList, "AssignDuty">;

const KINDS: DutyKind[] = ["POC", "BACKUP", "COORDINATOR"];

type DutyAction = "cancel" | "reassign" | "correct";

export default function AssignDutyScreen() {
  const { params } = useRoute<AssignRoute>();
  const [users, setUsers] = useState<User[]>([]);
  const [duties, setDuties] = useState<Duty[]>([]);
  const [missing, setMissing] = useState<DutyKind[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New-assignment form
  const [selectedKind, setSelectedKind] = useState<DutyKind>("POC");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [conflict, setConflict] = useState(false);

  // Per-duty action panel (cancel / reassign / attendance correction)
  const [activeDutyId, setActiveDutyId] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<DutyAction | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [reassignUserId, setReassignUserId] = useState<string | null>(null);
  const [correctedInTime, setCorrectedInTime] = useState("");
  const [correctedOutTime, setCorrectedOutTime] = useState("");

  const load = useCallback(async () => {
    try {
      const [userList, dutyRows, cov] = await Promise.all([
        fetchUsers(),
        fetchDuties({ session_id: params.sessionId }),
        fetchSessionCoverage(params.sessionId),
      ]);
      setUsers(userList.filter((u) => u.active));
      setDuties(dutyRows.filter((d) => d.status !== "CANCELLED"));
      setMissing(cov.missing as DutyKind[]);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load assignment info");
    } finally {
      setLoading(false);
    }
  }, [params.sessionId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? id;

  const closeActionPanel = () => {
    setActiveDutyId(null);
    setActiveAction(null);
    setReasonText("");
    setReassignUserId(null);
    setCorrectedInTime("");
    setCorrectedOutTime("");
  };

  const openAction = (dutyId: string, action: DutyAction) => {
    setActiveDutyId(dutyId);
    setActiveAction(action);
    setReasonText("");
    setReassignUserId(null);
    setCorrectedInTime("");
    setCorrectedOutTime("");
  };

  const onAssign = async () => {
    if (!selectedUserId) {
      Alert.alert("Pick a person", "Choose who should take this duty.");
      return;
    }
    setBusy(true);
    try {
      await assignDuty({
        session_id: params.sessionId,
        user_id: selectedUserId,
        kind: selectedKind,
        override_reason: conflict ? overrideReason.trim() || undefined : undefined,
      });
      setConflict(false);
      setOverrideReason("");
      setSelectedUserId(null);
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        setError("This person has a scheduling conflict. Add a reason below to assign anyway (Core/Deputy Core only).");
      } else {
        setError(e instanceof ApiError ? e.message : "Could not assign this duty");
      }
    } finally {
      setBusy(false);
    }
  };

  const onConfirmCancel = async () => {
    if (!activeDutyId || !reasonText.trim()) return;
    setBusy(true);
    try {
      await cancelDuty(activeDutyId, reasonText.trim());
      closeActionPanel();
      await load();
    } catch (e) {
      Alert.alert("Could not cancel", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onConfirmReassign = async () => {
    if (!activeDutyId || !reassignUserId || !reasonText.trim()) return;
    setBusy(true);
    try {
      await reassignDuty(activeDutyId, reassignUserId, reasonText.trim());
      closeActionPanel();
      await load();
    } catch (e) {
      Alert.alert("Could not reassign", e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onConfirmCorrection = async () => {
    if (!activeDutyId || !reasonText.trim()) return;
    if (!correctedInTime.trim() && !correctedOutTime.trim()) {
      Alert.alert("Nothing to correct", "Enter a corrected check-in and/or check-out time.");
      return;
    }
    setBusy(true);
    try {
      await correctAttendance(activeDutyId, {
        checked_in_at: correctedInTime.trim() ? new Date(correctedInTime.trim()).toISOString() : undefined,
        checked_out_at: correctedOutTime.trim() ? new Date(correctedOutTime.trim()).toISOString() : undefined,
        reason: reasonText.trim(),
      });
      closeActionPanel();
      await load();
    } catch (e) {
      Alert.alert("Could not correct attendance", e instanceof ApiError ? e.message : "Check the dates and try again");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{params.stage}</Text>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <Text style={styles.sectionLabel}>Current roster</Text>
      {missing.length > 0 && (
        <Text style={styles.missingHint}>Missing: {missing.join(", ")}</Text>
      )}

      {duties.length === 0 ? (
        <Text style={styles.empty}>No one assigned to this session yet.</Text>
      ) : (
        duties.map((duty) => {
          const st = statusColors[duty.status] ?? { fg: colors.muted, bg: "#EEF0F2" };
          const isActive = activeDutyId === duty.id;
          return (
            <View key={duty.id} style={styles.dutyCard}>
              <View style={styles.dutyHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dutyName}>{userName(duty.user_id)}</Text>
                  <Text style={styles.dutyKind}>{duty.kind}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                  <Text style={[styles.statusBadgeText, { color: st.fg }]}>{duty.status.replace(/_/g, " ")}</Text>
                </View>
              </View>
              {(duty.checked_in_at || duty.checked_out_at) && (
                <Text style={styles.attendanceInfo}>
                  {duty.checked_in_at ? `In: ${format(parseISO(duty.checked_in_at), "h:mm a")}` : "Not checked in"}
                  {duty.checked_out_at ? ` · Out: ${format(parseISO(duty.checked_out_at), "h:mm a")}` : ""}
                </Text>
              )}

              <View style={styles.dutyActions}>
                <Pressable style={styles.smallAction} onPress={() => openAction(duty.id, "reassign")}>
                  <Text style={styles.smallActionText}>Reassign</Text>
                </Pressable>
                <Pressable style={styles.smallAction} onPress={() => openAction(duty.id, "correct")}>
                  <Text style={styles.smallActionText}>Fix attendance</Text>
                </Pressable>
                <Pressable style={[styles.smallAction, styles.smallActionDanger]} onPress={() => openAction(duty.id, "cancel")}>
                  <Text style={styles.smallActionDangerText}>Cancel</Text>
                </Pressable>
              </View>

              {isActive && activeAction === "cancel" && (
                <View style={styles.actionPanel}>
                  <Text style={styles.fieldLabel}>Reason for cancelling</Text>
                  <TextInput style={styles.input} value={reasonText} onChangeText={setReasonText} placeholder="Why cancel this duty?" placeholderTextColor={colors.muted} />
                  <View style={styles.actionPanelButtons}>
                    <Pressable style={styles.confirmDangerButton} disabled={busy || !reasonText.trim()} onPress={onConfirmCancel}>
                      <Text style={styles.confirmDangerButtonText}>Confirm cancel</Text>
                    </Pressable>
                    <Pressable style={styles.dismissButton} onPress={closeActionPanel}>
                      <Text style={styles.dismissButtonText}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {isActive && activeAction === "reassign" && (
                <View style={styles.actionPanel}>
                  <Text style={styles.fieldLabel}>Reassign to</Text>
                  <ScrollView style={styles.userList} nestedScrollEnabled>
                    {users
                      .filter((u) => u.id !== duty.user_id)
                      .map((u) => (
                        <Pressable
                          key={u.id}
                          style={[styles.userRow, reassignUserId === u.id && styles.userRowActive]}
                          onPress={() => setReassignUserId(u.id)}
                        >
                          <Text style={styles.userName}>{u.name}</Text>
                          <Text style={styles.userRole}>{u.role}</Text>
                        </Pressable>
                      ))}
                  </ScrollView>
                  <Text style={styles.fieldLabel}>Reason</Text>
                  <TextInput style={styles.input} value={reasonText} onChangeText={setReasonText} placeholder="Why reassign this duty?" placeholderTextColor={colors.muted} />
                  <View style={styles.actionPanelButtons}>
                    <Pressable style={styles.confirmButton} disabled={busy || !reassignUserId || !reasonText.trim()} onPress={onConfirmReassign}>
                      <Text style={styles.confirmButtonText}>Confirm reassign</Text>
                    </Pressable>
                    <Pressable style={styles.dismissButton} onPress={closeActionPanel}>
                      <Text style={styles.dismissButtonText}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {isActive && activeAction === "correct" && (
                <View style={styles.actionPanel}>
                  <Text style={styles.fieldLabel}>Corrected check-in (leave blank to keep as-is)</Text>
                  <TextInput style={styles.input} value={correctedInTime} onChangeText={setCorrectedInTime} placeholder="2026-12-10 13:55" placeholderTextColor={colors.muted} />
                  <Text style={styles.fieldLabel}>Corrected check-out (leave blank to keep as-is)</Text>
                  <TextInput style={styles.input} value={correctedOutTime} onChangeText={setCorrectedOutTime} placeholder="2026-12-10 16:05" placeholderTextColor={colors.muted} />
                  <Text style={styles.fieldLabel}>Reason (required)</Text>
                  <TextInput style={styles.input} value={reasonText} onChangeText={setReasonText} placeholder="Why correct this record?" placeholderTextColor={colors.muted} />
                  <View style={styles.actionPanelButtons}>
                    <Pressable style={styles.confirmButton} disabled={busy || !reasonText.trim()} onPress={onConfirmCorrection}>
                      <Text style={styles.confirmButtonText}>Save correction</Text>
                    </Pressable>
                    <Pressable style={styles.dismissButton} onPress={closeActionPanel}>
                      <Text style={styles.dismissButtonText}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })
      )}

      <Text style={styles.sectionLabel}>Assign someone new</Text>
      <View style={styles.kindRow}>
        {KINDS.map((k) => (
          <Pressable key={k} style={[styles.kindChip, selectedKind === k && styles.kindChipActive]} onPress={() => setSelectedKind(k)}>
            <Text style={[styles.kindChipText, selectedKind === k && styles.kindChipTextActive]}>{k}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView style={styles.userList} nestedScrollEnabled>
        {users.map((u) => (
          <Pressable key={u.id} style={[styles.userRow, selectedUserId === u.id && styles.userRowActive]} onPress={() => setSelectedUserId(u.id)}>
            <Text style={styles.userName}>{u.name}</Text>
            <Text style={styles.userRole}>{u.role}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {conflict && (
        <>
          <Text style={styles.fieldLabel}>Override reason</Text>
          <TextInput
            style={styles.input}
            value={overrideReason}
            onChangeText={setOverrideReason}
            placeholder="Why assign despite the conflict?"
            placeholderTextColor={colors.muted}
          />
        </>
      )}

      <Pressable style={[styles.assignButton, busy && styles.assignButtonDisabled]} disabled={busy} onPress={onAssign}>
        {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.assignButtonText}>Assign duty</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  title: { fontSize: 20, fontWeight: "700", color: colors.text },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.xl, marginBottom: spacing.sm },
  missingHint: { fontSize: 12, color: colors.critical, marginBottom: spacing.sm, fontWeight: "600" },
  empty: { color: colors.muted, fontSize: 14 },
  dutyCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  dutyHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  dutyName: { fontSize: 14, fontWeight: "700", color: colors.text },
  dutyKind: { fontSize: 12, color: colors.muted, marginTop: 2 },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm },
  statusBadgeText: { fontSize: 11, fontWeight: "700" },
  attendanceInfo: { fontSize: 12, color: colors.muted, marginTop: spacing.xs },
  dutyActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm, flexWrap: "wrap" },
  smallAction: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs + 2, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.primary },
  smallActionText: { fontSize: 12, color: colors.primary, fontWeight: "600" },
  smallActionDanger: { borderColor: colors.critical },
  smallActionDangerText: { fontSize: 12, color: colors.critical, fontWeight: "600" },
  actionPanel: { marginTop: spacing.md, backgroundColor: colors.background, borderRadius: radius.md, padding: spacing.md },
  actionPanelButtons: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  confirmButton: { backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  confirmButtonText: { color: colors.primaryText, fontSize: 13, fontWeight: "600" },
  confirmDangerButton: { backgroundColor: colors.critical, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  confirmDangerButtonText: { color: colors.primaryText, fontSize: 13, fontWeight: "600" },
  dismissButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  dismissButtonText: { color: colors.muted, fontSize: 13 },
  kindRow: { flexDirection: "row", gap: spacing.sm },
  kindChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  kindChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  kindChipText: { fontSize: 13, color: colors.text },
  kindChipTextActive: { color: colors.primaryText, fontWeight: "600" },
  userList: { maxHeight: 180, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  userRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  userRowActive: { backgroundColor: colors.infoBg },
  userName: { fontSize: 14, color: colors.text },
  userRole: { fontSize: 11, color: colors.muted },
  fieldLabel: { fontSize: 12, color: colors.muted, marginTop: spacing.sm, marginBottom: spacing.xs },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm + 2, fontSize: 14, color: colors.text, backgroundColor: colors.surface },
  assignButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, alignItems: "center", marginTop: spacing.xl },
  assignButtonDisabled: { opacity: 0.6 },
  assignButtonText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

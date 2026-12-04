import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, TextInput } from "react-native";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { format, parseISO } from "date-fns";
import { fetchTask, fetchTaskComments, setTaskStatus, addTaskComment, fetchUsers } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { OpsTask, TaskComment, TaskStatus, User } from "../types";
import type { TasksStackParamList } from "../navigation/RootNavigator";
import { colors, spacing, radius, severityColors } from "../theme";

type DetailRoute = RouteProp<TasksStackParamList, "TaskDetail">;

const STATUS_OPTIONS: TaskStatus[] = ["OPEN", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"];

export default function TaskDetailScreen() {
  const { params } = useRoute<DetailRoute>();
  const { user: me } = useAuth();
  const [task, setTask] = useState<OpsTask | null>(null);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newComment, setNewComment] = useState("");

  const load = useCallback(async () => {
    try {
      const [t, c, userList] = await Promise.all([fetchTask(params.taskId), fetchTaskComments(params.taskId), fetchUsers()]);
      setTask(t);
      setComments(c);
      setUsers(userList);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load this task");
    } finally {
      setLoading(false);
    }
  }, [params.taskId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const canAct = !!task && !!me && (task.assigned_to === me.id || ["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"].includes(me.role));
  const userName = (id: string | null) => (id ? users.find((u) => u.id === id)?.name ?? id : "Unassigned");

  const onSetStatus = async (status: TaskStatus) => {
    setBusy(true);
    try {
      await setTaskStatus(params.taskId, status);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not update status");
    } finally {
      setBusy(false);
    }
  };

  const onAddComment = async () => {
    if (!newComment.trim()) return;
    setBusy(true);
    try {
      await addTaskComment(params.taskId, newComment.trim());
      setNewComment("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not add comment");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !task) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const pr = severityColors[task.priority] ?? { fg: colors.muted, bg: "#EEF0F2" };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      )}

      <Text style={styles.title}>{task.title}</Text>
      <View style={styles.badgeRow}>
        <View style={[styles.badge, { backgroundColor: pr.bg }]}>
          <Text style={[styles.badgeText, { color: pr.fg }]}>{task.priority}</Text>
        </View>
        <View style={styles.badge}>
          <Text style={[styles.badgeText, { color: colors.muted }]}>{task.status.replace(/_/g, " ")}</Text>
        </View>
      </View>

      <Text style={styles.meta}>Assigned to {userName(task.assigned_to)}</Text>
      {task.deadline && <Text style={styles.meta}>Due {format(parseISO(task.deadline), "d MMM, h:mm a")}</Text>}

      <Text style={styles.sectionLabel}>Description</Text>
      <Text style={styles.description}>{task.description}</Text>

      {canAct && (
        <>
          <Text style={styles.sectionLabel}>Update status</Text>
          <View style={styles.statusRow}>
            {STATUS_OPTIONS.map((s) => (
              <Pressable
                key={s}
                style={[styles.statusChip, task.status === s && styles.statusChipActive]}
                disabled={busy}
                onPress={() => onSetStatus(s)}
              >
                <Text style={[styles.statusChipText, task.status === s && styles.statusChipTextActive]}>{s.replace(/_/g, " ")}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Text style={styles.sectionLabel}>Comments</Text>
      {comments.length === 0 ? (
        <Text style={styles.empty}>No comments yet.</Text>
      ) : (
        comments.map((c) => (
          <View key={c.id} style={styles.commentRow}>
            <Text style={styles.commentAuthor}>{userName(c.author_id)}</Text>
            <Text style={styles.commentText}>{c.comment}</Text>
            <Text style={styles.commentDate}>{format(parseISO(c.created_at), "d MMM, h:mm a")}</Text>
          </View>
        ))
      )}

      {canAct && (
        <View style={styles.commentForm}>
          <TextInput
            style={styles.input}
            value={newComment}
            onChangeText={setNewComment}
            placeholder="Add a comment…"
            placeholderTextColor={colors.muted}
            multiline
          />
          <Pressable style={[styles.commentButton, (!newComment.trim() || busy) && styles.commentButtonDisabled]} disabled={!newComment.trim() || busy} onPress={onAddComment}>
            <Text style={styles.commentButtonText}>Post comment</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  title: { fontSize: 20, fontWeight: "700", color: colors.text },
  badgeRow: { flexDirection: "row", gap: spacing.xs, marginTop: spacing.sm },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: "#EEF0F2" },
  badgeText: { fontSize: 11, fontWeight: "700" },
  meta: { fontSize: 13, color: colors.muted, marginTop: spacing.sm },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: spacing.xl, marginBottom: spacing.sm },
  description: { fontSize: 14, color: colors.text, lineHeight: 20 },
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  statusChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  statusChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  statusChipText: { fontSize: 12, color: colors.text },
  statusChipTextActive: { color: colors.primaryText, fontWeight: "600" },
  empty: { color: colors.muted, fontSize: 13 },
  commentRow: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  commentAuthor: { fontSize: 12, fontWeight: "700", color: colors.text },
  commentText: { fontSize: 13, color: colors.text, marginTop: 2 },
  commentDate: { fontSize: 11, color: colors.muted, marginTop: spacing.xs },
  commentForm: { marginTop: spacing.md },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, fontSize: 14, color: colors.text, backgroundColor: colors.surface, minHeight: 60, textAlignVertical: "top" },
  commentButton: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.sm + 2, alignItems: "center", marginTop: spacing.sm },
  commentButtonDisabled: { opacity: 0.5 },
  commentButtonText: { color: colors.primaryText, fontWeight: "600", fontSize: 14 },
  errorBanner: { backgroundColor: colors.criticalBg, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  errorBannerText: { color: colors.critical, fontSize: 13 },
});

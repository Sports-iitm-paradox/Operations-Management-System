import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { NavigationContainer } from "@react-navigation/native";
import { useAuth } from "../auth/AuthContext";
import LoginScreen from "../screens/LoginScreen";
import DutiesScreen from "../screens/DutiesScreen";
import IssuesScreen from "../screens/IssuesScreen";
import IssueDetailScreen from "../screens/IssueDetailScreen";
import CreateIssueScreen from "../screens/CreateIssueScreen";
import NotificationsScreen from "../screens/NotificationsScreen";
import DashboardScreen from "../screens/DashboardScreen";
import CalendarScreen from "../screens/CalendarScreen";
import TeamScreen from "../screens/TeamScreen";
import AuditScreen from "../screens/AuditScreen";
import EventsScreen from "../screens/EventsScreen";
import CreateEventScreen from "../screens/CreateEventScreen";
import EventDetailScreen from "../screens/EventDetailScreen";
import AssignDutyScreen from "../screens/AssignDutyScreen";
import RegistrationScreen from "../screens/RegistrationScreen";
import MoreMenuScreen from "../screens/MoreMenuScreen";
import CreateUserScreen from "../screens/CreateUserScreen";
import TasksScreen from "../screens/TasksScreen";
import TaskDetailScreen from "../screens/TaskDetailScreen";
import CreateTaskScreen from "../screens/CreateTaskScreen";
import DocumentsScreen from "../screens/DocumentsScreen";
import DocumentDetailScreen from "../screens/DocumentDetailScreen";
import CreateDocumentScreen from "../screens/CreateDocumentScreen";
import VerticalsScreen from "../screens/VerticalsScreen";
import { colors } from "../theme";

export type IssuesStackParamList = {
  IssuesList: undefined;
  IssueDetail: { issueId: string };
  CreateIssue: undefined;
};

export type TasksStackParamList = {
  TasksList: undefined;
  TaskDetail: { taskId: string };
  CreateTask: undefined;
};

export type ManagementStackParamList = {
  EventsList: undefined;
  CreateEvent: undefined;
  EventDetail: { eventId: string };
  AssignDuty: { sessionId: string; stage: string };
  Registration: { eventId: string };
};

export type DocumentsStackParamList = {
  DocumentsList: undefined;
  DocumentDetail: { documentId: string };
  CreateDocument: undefined;
};

export type MoreStackParamList = {
  MoreMenu: undefined;
  Events: undefined; // nested management stack entry
  Calendar: undefined;
  Notifications: undefined;
  Team: undefined;
  CreateUser: undefined;
  Verticals: undefined;
  Documents: undefined; // nested documents stack entry
  Audit: undefined;
};

const RootStack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();
const IssuesStack = createNativeStackNavigator<IssuesStackParamList>();
const TasksStack = createNativeStackNavigator<TasksStackParamList>();
const ManagementStack = createNativeStackNavigator<ManagementStackParamList>();
const DocumentsStack = createNativeStackNavigator<DocumentsStackParamList>();
const MoreStack = createNativeStackNavigator<MoreStackParamList>();

// Management views call endpoints the backend restricts to MANAGE =
// {CORE, DEPUTY_CORE, SUPER_COORDINATOR, COORDINATOR} (security.py
// POLICY). Volunteers would just see 403s, so these are hidden from the
// More menu rather than shown-then-erroring.
const MANAGEMENT_ROLES = new Set(["CORE", "DEPUTY_CORE", "SUPER_COORDINATOR", "COORDINATOR"]);

const stackHeaderOptions = { headerStyle: { backgroundColor: colors.surface }, headerTitleStyle: { color: colors.text } };

function IssuesStackNavigator() {
  return (
    <IssuesStack.Navigator screenOptions={stackHeaderOptions}>
      <IssuesStack.Screen name="IssuesList" component={IssuesScreen} options={{ title: "Issues" }} />
      <IssuesStack.Screen name="IssueDetail" component={IssueDetailScreen} options={{ title: "Issue" }} />
      <IssuesStack.Screen name="CreateIssue" component={CreateIssueScreen} options={{ title: "Report an issue" }} />
    </IssuesStack.Navigator>
  );
}

function TasksStackNavigator() {
  return (
    <TasksStack.Navigator screenOptions={stackHeaderOptions}>
      <TasksStack.Screen name="TasksList" component={TasksScreen} options={{ title: "Tasks" }} />
      <TasksStack.Screen name="TaskDetail" component={TaskDetailScreen} options={{ title: "Task" }} />
      <TasksStack.Screen name="CreateTask" component={CreateTaskScreen} options={{ title: "New task" }} />
    </TasksStack.Navigator>
  );
}

function ManagementStackNavigator() {
  return (
    <ManagementStack.Navigator screenOptions={stackHeaderOptions}>
      <ManagementStack.Screen name="EventsList" component={EventsScreen} options={{ title: "Events" }} />
      <ManagementStack.Screen name="CreateEvent" component={CreateEventScreen} options={{ title: "New event" }} />
      <ManagementStack.Screen name="EventDetail" component={EventDetailScreen} options={{ title: "Event" }} />
      <ManagementStack.Screen name="AssignDuty" component={AssignDutyScreen} options={{ title: "Duty roster" }} />
      <ManagementStack.Screen name="Registration" component={RegistrationScreen} options={{ title: "Registration" }} />
    </ManagementStack.Navigator>
  );
}

function DocumentsStackNavigator() {
  return (
    <DocumentsStack.Navigator screenOptions={stackHeaderOptions}>
      <DocumentsStack.Screen name="DocumentsList" component={DocumentsScreen} options={{ title: "Documents" }} />
      <DocumentsStack.Screen name="DocumentDetail" component={DocumentDetailScreen} options={{ title: "Document" }} />
      <DocumentsStack.Screen name="CreateDocument" component={CreateDocumentScreen} options={{ title: "New document" }} />
    </DocumentsStack.Navigator>
  );
}

// Everything occasional lives behind "More" so the bottom tab bar stays at
// a sane size (Dashboard/Duties/Issues/Tasks/More) regardless of how many
// modules the app grows to cover.
function MoreStackNavigator() {
  const { user } = useAuth();
  const canManage = !!user && MANAGEMENT_ROLES.has(user.role);

  return (
    <MoreStack.Navigator screenOptions={stackHeaderOptions}>
      <MoreStack.Screen name="MoreMenu" component={MoreMenuScreen} options={{ title: "More", headerShown: false }} />
      <MoreStack.Screen name="Documents" component={DocumentsStackNavigator} options={{ title: "Documents", headerShown: false }} />
      <MoreStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Notifications" }} />
      {canManage && <MoreStack.Screen name="Events" component={ManagementStackNavigator} options={{ title: "Events", headerShown: false }} />}
      {canManage && <MoreStack.Screen name="Calendar" component={CalendarScreen} options={{ title: "Calendar" }} />}
      {canManage && <MoreStack.Screen name="Team" component={TeamScreen} options={{ title: "Team" }} />}
      {canManage && <MoreStack.Screen name="CreateUser" component={CreateUserScreen} options={{ title: "Add member" }} />}
      {canManage && <MoreStack.Screen name="Verticals" component={VerticalsScreen} options={{ title: "Verticals" }} />}
      {canManage && <MoreStack.Screen name="Audit" component={AuditScreen} options={{ title: "Audit log" }} />}
    </MoreStack.Navigator>
  );
}

function MainTabs() {
  const { user } = useAuth();
  const canManage = !!user && MANAGEMENT_ROLES.has(user.role);

  return (
    <Tabs.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      {canManage && <Tabs.Screen name="Dashboard" component={DashboardScreen} options={{ title: "Dashboard" }} />}
      <Tabs.Screen name="Duties" component={DutiesScreen} options={{ title: "My Duties" }} />
      <Tabs.Screen name="IssuesTab" component={IssuesStackNavigator} options={{ title: "Issues" }} />
      <Tabs.Screen name="TasksTab" component={TasksStackNavigator} options={{ title: "Tasks" }} />
      <Tabs.Screen name="MoreTab" component={MoreStackNavigator} options={{ title: "More" }} />
    </Tabs.Navigator>
  );
}

export default function RootNavigator() {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  return (
    <NavigationContainer>
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        {user ? (
          <RootStack.Screen name="Main" component={MainTabs} />
        ) : (
          <RootStack.Screen name="Login" component={LoginScreen} />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}

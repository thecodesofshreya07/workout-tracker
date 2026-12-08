import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('workout-reminders', {
        name: 'Workout Reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
      await Notifications.setNotificationChannelAsync('rest-timer', {
        name: 'Rest Timer',
        importance: Notifications.AndroidImportance.HIGH,
      });
    } catch {
      // Expo Go on Android may not support custom notification channels
    }
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  if (existingStatus === 'granted') return true;

  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export interface PlanDayNotificationInput {
  day_of_week: number; // 0 (Sun) - 6 (Sat)
  workout_name: string;
  is_rest_day: boolean;
}

export async function reschedulePlanNotifications(
  planDays: PlanDayNotificationInput[],
  notificationTime: string
): Promise<boolean> {
  const granted = await ensureNotificationPermissions();
  if (!granted) return false;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const item of scheduled) {
    if (item.content.data?.kind === 'plan-reminder') {
      await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
  }

  const match = /^(\d{1,2}):(\d{2})$/.exec(notificationTime.trim());
  const hour = match ? Math.min(23, Math.max(0, parseInt(match[1], 10))) : 8;
  const minute = match ? Math.min(59, Math.max(0, parseInt(match[2], 10))) : 0;

  for (const day of planDays) {
    if (day.is_rest_day) continue;
    const weekday = day.day_of_week + 1; // Expo: 1 = Sunday .. 7 = Saturday
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Workout Reminder',
        body: day.workout_name || 'Time for your planned workout',
        data: { kind: 'plan-reminder', dayOfWeek: day.day_of_week },
        ...(Platform.OS === 'android' ? { channelId: 'workout-reminders' } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour,
        minute,
      },
    });
  }

  return true;
}

export async function scheduleRestNotification(
  seconds: number
): Promise<string | null> {
  const granted = await ensureNotificationPermissions();
  if (!granted || seconds <= 0) return null;

  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Rest Complete',
      body: 'Rest is finished. Time for your next workout.',
      data: { kind: 'rest-timer' },
      ...(Platform.OS === 'android' ? { channelId: 'rest-timer' } : {}),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + seconds * 1000),
    },
  });
  return id;
}

export async function sendRestCompleteNow(): Promise<void> {
  const granted = await ensureNotificationPermissions();
  if (!granted) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Rest Complete',
      body: 'Rest is finished. Time for your next workout.',
      data: { kind: 'rest-timer' },
      ...(Platform.OS === 'android' ? { channelId: 'rest-timer' } : {}),
    },
    trigger: null,
  });
}

export async function cancelNotificationById(id: string | null): Promise<void> {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Ignore if already fired or cancelled
  }
}

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

interface TodayWorkoutWidgetProps {
  workoutName: string;
  subtitle: string;
}

export function TodayWorkoutWidget({
  workoutName,
  subtitle,
}: TodayWorkoutWidgetProps) {
  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#1A1A20',
        borderRadius: 24,
        padding: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget
        style={{
          flex: 1,
          flexDirection: 'column',
          justifyContent: 'center',
        }}
      >
        <TextWidget
          text="TODAY'S WORKOUT"
          style={{
            fontSize: 11,
            color: '#9B8AFB',
            fontWeight: 'bold',
          }}
        />
        <TextWidget
          text={workoutName}
          style={{
            fontSize: 18,
            color: '#F4F4F6',
            fontWeight: 'bold',
            marginTop: 4,
          }}
        />
        <TextWidget
          text={subtitle}
          style={{
            fontSize: 12,
            color: '#9A9AA6',
            marginTop: 2,
          }}
        />
      </FlexWidget>

      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: 'workout-tracker://today' }}
        style={{
          backgroundColor: '#9B8AFB',
          borderRadius: 999,
          paddingHorizontal: 18,
          paddingVertical: 10,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <TextWidget
          text="Start"
          style={{
            fontSize: 14,
            color: '#FFFFFF',
            fontWeight: 'bold',
          }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}

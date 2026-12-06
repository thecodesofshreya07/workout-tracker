import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { TodayWorkoutWidget } from './TodayWorkoutWidget';

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  switch (props.widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
      props.renderWidget(
        <TodayWorkoutWidget
          workoutName="Today's Workout"
          subtitle="Tap Start to open session"
        />
      );
      break;
    default:
      break;
  }
}

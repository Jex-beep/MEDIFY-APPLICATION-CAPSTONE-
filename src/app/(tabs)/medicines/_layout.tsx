import { Stack } from 'expo-router';

/**
 * Medicines tab: the list plus the add and edit forms, as a stack inside the tab so the
 * Medicines tab stays selected on /medicines/new and /medicines/{id}. Headers come from the
 * app shell, so the stack draws none.
 */
export default function MedicinesLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}

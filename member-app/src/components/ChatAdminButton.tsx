import React from "react";
import { Alert, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Linking from "expo-linking";

import { buildWaLink, type WhatsAppContext, type WhatsAppData } from "../lib/whatsapp";

interface ChatAdminButtonProps {
  context: WhatsAppContext;
  data?: WhatsAppData;
  className?: string;
  disabled?: boolean;
}

export const ChatAdminButton: React.FC<ChatAdminButtonProps> = ({
  context,
  data,
  className,
  disabled = false,
}) => {
  const waLink = buildWaLink(context, data);

  if (!waLink) {
    return null;
  }

  const handlePress = async () => {
    try {
      // Android can launch an HTTPS intent even when the package query cannot see a handler.
      await Linking.openURL(waLink);
    } catch {
      Alert.alert(
        "Tidak dapat membuka WhatsApp",
        "Pastikan WhatsApp atau browser tersedia di perangkat Anda, lalu coba lagi."
      );
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Chat Admin melalui WhatsApp"
      accessibilityState={{ disabled }}
      className={`w-full min-h-[52px] px-4 py-4 rounded-xl flex-row items-center justify-center bg-zinc-900 border border-emerald-500/40 active:bg-zinc-800 disabled:opacity-50 ${className ?? ""}`}
    >
      <Ionicons name="logo-whatsapp" size={20} color="#34d399" />
      <Text className="ml-2 shrink text-center text-emerald-400 font-bold text-base">
        Chat Admin
      </Text>
    </TouchableOpacity>
  );
};

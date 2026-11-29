export type WhatsAppContext = "home" | "schedule" | "session" | "membership";

export interface WhatsAppData {
  className?: string;
  date?: string;
  sessionTime?: string;
  packageName?: string;
}

const configuredNumber = process.env.EXPO_PUBLIC_ADMIN_WA_NUMBER?.trim() ?? "";
const digits = configuredNumber.replace(/\D/g, "");
// Accept a formatted international number while rejecting placeholders and local prefixes.
const adminNumber =
  /^\+?[\d\s().-]+$/.test(configuredNumber) && /^[1-9]\d{6,14}$/.test(digits)
    ? digits
    : null;

export function buildWaLink(
  context: WhatsAppContext,
  data: WhatsAppData = {}
): string | null {
  if (!adminNumber) {
    return null;
  }

  let message = "";

  switch (context) {
    case "home":
      message =
        "Halo Admin Revira Gym, saya ingin bertanya mengenai informasi gym.";
      break;

    case "schedule":
    case "session":
      message = `Halo Admin Revira Gym, saya ingin bertanya mengenai kelas ${
        data.className?.trim() || "ini"
      }${data.date ? ` pada ${data.date}` : ""}${
        data.sessionTime ? ` pukul ${data.sessionTime}` : ""
      }.`;
      break;

    case "membership":
      message = `Halo Admin Revira Gym, saya ingin bertanya mengenai ${
        data.packageName?.trim() || "paket membership"
      } dan ingin melakukan pendaftaran atau perpanjangan membership.`;
      break;
  }

  return `https://wa.me/${adminNumber}?text=${encodeURIComponent(message)}`;
}

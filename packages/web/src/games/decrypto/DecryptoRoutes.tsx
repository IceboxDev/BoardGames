import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RouteFallback } from "../../components/RouteFallback";
import type { GameComponentProps } from "../types";
import Decrypto from "./Decrypto";

const CompanionScreen = lazy(() => import("./companion/CompanionScreen"));

// Singleplayer is the game against the AI (`solo`); the Companion — code
// cards, sand timer and tokens for a game at the table — is `solo/companion`.
export default function DecryptoRoutes({ source }: GameComponentProps) {
  if (source !== "solo") return <Decrypto source={source} />;
  return (
    <Routes>
      <Route index element={<Decrypto source="solo" />} />
      <Route
        path="companion"
        element={
          <Suspense fallback={<RouteFallback />}>
            <CompanionScreen />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/play/decrypto/solo" replace />} />
    </Routes>
  );
}

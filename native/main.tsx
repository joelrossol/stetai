import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import "./native.css";
import { dress } from "./menu";
import { Shell } from "./shell";

createRoot(document.getElementById("stet")!).render(<Shell />);
void dress();

"use client";
import { useEffect, useState } from "react";

/* "Buongiorno · lunedì 1 dicembre": calcolato nel browser, con l'ora del telefono
   (il server lavora in un altro fuso orario). */
export function Saluto() {
  const [testo, setTesto] = useState("Bentornato");
  useEffect(() => {
    const h = new Date().getHours();
    setTesto((h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera") + " · " +
      new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }));
  }, []);
  return <p className="h-k">{testo}</p>;
}

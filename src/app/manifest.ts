import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Suivi repas",
    short_name: "Repas",
    description: "Checklist quotidienne et calendrier mensuel du plan alimentaire.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3eadb",
    theme_color: "#f3eadb",
    lang: "fr",
  };
}

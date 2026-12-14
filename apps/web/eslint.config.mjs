import next from "eslint-config-next";

export default [
  ...next,
  { ignores: [".next/**", "out/**", "android/**", "public/**"] },
  {
    rules: {
      // Falso positivo con dnd-kit: useSortable/useDraggable devuelven objetos que contienen refs
      "react-hooks/refs": "off",
      // Sincronizamos a propósito estado local con cambios remotos (Realtime / IA)
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];

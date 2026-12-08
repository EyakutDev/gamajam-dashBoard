import { z } from "zod";

/** Doğrulama mesajları Türkçe; eksik alanlar için sade "Bu alan zorunlu." mesajı. */
z.config(z.locales.tr());
z.config({
  customError: (iss) => {
    if (iss.code === "invalid_type" && (iss.input === undefined || iss.input === null || iss.input === "" || Number.isNaN(iss.input))) return "Bu alan zorunlu.";
    return undefined;
  },
});

export {};

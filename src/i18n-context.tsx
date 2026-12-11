// 語言切換的 React Context：包在 App 外層，語言一改就整樹重渲染，
// 各元件 import { t } from "../i18n" 即可拿到新語言的翻譯。
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getLanguage, onLanguageChange, setLanguage, t, type Language } from "./i18n";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: typeof t;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: getLanguage(),
  setLanguage,
  t,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getLanguage());

  useEffect(() => onLanguageChange(() => setLanguageState(getLanguage())), []);

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage: (lang) => {
          setLanguage(lang);
          setLanguageState(lang);
        },
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

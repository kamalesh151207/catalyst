import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';

export interface SupportedLanguage {
  code: string;
  base_code: string;
  name: string;
  native_name: string;
  script: string;
  rtl: boolean;
  ai_supported: boolean;
  stt_web_supported: boolean;
  tts_web_supported: boolean;
  embedding_supported: boolean;
}

const DEFAULT_SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: 'af-ZA', base_code: 'af', name: 'Afrikaans', native_name: 'Afrikaans', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'sq-AL', base_code: 'sq', name: 'Albanian', native_name: 'Shqip', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'am-ET', base_code: 'am', name: 'Amharic', native_name: 'አማርኛ', script: 'Ethiopic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'ar-SA', base_code: 'ar', name: 'Arabic', native_name: 'العربية', script: 'Arabic', rtl: true, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'hy-AM', base_code: 'hy', name: 'Armenian', native_name: 'Հայերեն', script: 'Armenian', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'as-IN', base_code: 'as', name: 'Assamese', native_name: 'অসমীয়া', script: 'Bengali', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'az-AZ', base_code: 'az', name: 'Azerbaijani', native_name: 'Azərbaycan', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'eu-ES', base_code: 'eu', name: 'Basque', native_name: 'Euskara', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'be-BY', base_code: 'be', name: 'Belarusian', native_name: 'Беларуская', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'bn-IN', base_code: 'bn', name: 'Bengali', native_name: 'বাংলা', script: 'Bengali', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'bs-BA', base_code: 'bs', name: 'Bosnian', native_name: 'Bosanski', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'bg-BG', base_code: 'bg', name: 'Bulgarian', native_name: 'Български', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'my-MM', base_code: 'my', name: 'Burmese', native_name: 'မြန်မာ', script: 'Myanmar', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'ca-ES', base_code: 'ca', name: 'Catalan', native_name: 'Català', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'zh-CN', base_code: 'zh', name: 'Chinese (Simplified)', native_name: '中文 (简体)', script: 'Han', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'zh-TW', base_code: 'zh', name: 'Chinese (Traditional)', native_name: '中文 (繁體)', script: 'Han', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'hr-HR', base_code: 'hr', name: 'Croatian', native_name: 'Hrvatski', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'cs-CZ', base_code: 'cs', name: 'Czech', native_name: 'Čeština', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'da-DK', base_code: 'da', name: 'Danish', native_name: 'Dansk', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'nl-NL', base_code: 'nl', name: 'Dutch', native_name: 'Nederlands', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'en-US', base_code: 'en', name: 'English', native_name: 'English', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'et-EE', base_code: 'et', name: 'Estonian', native_name: 'Eesti', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'fil-PH', base_code: 'fil', name: 'Filipino', native_name: 'Filipino', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'fi-FI', base_code: 'fi', name: 'Finnish', native_name: 'Suomi', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'fr-FR', base_code: 'fr', name: 'French', native_name: 'Français', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'gl-ES', base_code: 'gl', name: 'Galician', native_name: 'Galego', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ka-GE', base_code: 'ka', name: 'Georgian', native_name: 'ქართული', script: 'Georgian', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'de-DE', base_code: 'de', name: 'German', native_name: 'Deutsch', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'el-GR', base_code: 'el', name: 'Greek', native_name: 'Ελληνικά', script: 'Greek', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'gu-IN', base_code: 'gu', name: 'Gujarati', native_name: 'ગુજરાતી', script: 'Gujarati', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ht-HT', base_code: 'ht', name: 'Haitian Creole', native_name: 'Kreyòl Ayisyen', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'ha-NG', base_code: 'ha', name: 'Hausa', native_name: 'Hausa', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'he-IL', base_code: 'he', name: 'Hebrew', native_name: 'עברית', script: 'Hebrew', rtl: true, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'hi-IN', base_code: 'hi', name: 'Hindi', native_name: 'हिन्दी', script: 'Devanagari', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'hu-HU', base_code: 'hu', name: 'Hungarian', native_name: 'Magyar', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'is-IS', base_code: 'is', name: 'Icelandic', native_name: 'Íslenska', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ig-NG', base_code: 'ig', name: 'Igbo', native_name: 'Igbo', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'id-ID', base_code: 'id', name: 'Indonesian', native_name: 'Bahasa Indonesia', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ga-IE', base_code: 'ga', name: 'Irish', native_name: 'Gaeilge', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'it-IT', base_code: 'it', name: 'Italian', native_name: 'Italiano', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ja-JP', base_code: 'ja', name: 'Japanese', native_name: '日本語', script: 'Japanese', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'jv-ID', base_code: 'jv', name: 'Javanese', native_name: 'Basa Jawa', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'kn-IN', base_code: 'kn', name: 'Kannada', native_name: 'ಕನ್ನಡ', script: 'Kannada', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'kk-KZ', base_code: 'kk', name: 'Kazakh', native_name: 'Қазақша', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'km-KH', base_code: 'km', name: 'Khmer', native_name: 'ខ្មែរ', script: 'Khmer', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'ko-KR', base_code: 'ko', name: 'Korean', native_name: '한국어', script: 'Hangul', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ku-TR', base_code: 'ku', name: 'Kurdish', native_name: 'Kurdî', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'ky-KG', base_code: 'ky', name: 'Kyrgyz', native_name: 'Кыргызча', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'lo-LA', base_code: 'lo', name: 'Lao', native_name: 'ລາວ', script: 'Lao', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'la-VA', base_code: 'la', name: 'Latin', native_name: 'Latina', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'lv-LV', base_code: 'lv', name: 'Latvian', native_name: 'Latviešu', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'lt-LT', base_code: 'lt', name: 'Lithuanian', native_name: 'Lietuvių', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'mk-MK', base_code: 'mk', name: 'Macedonian', native_name: 'Македонски', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'ms-MY', base_code: 'ms', name: 'Malay', native_name: 'Bahasa Melayu', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ml-IN', base_code: 'ml', name: 'Malayalam', native_name: 'മലയാളം', script: 'Malayalam', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'mt-MT', base_code: 'mt', name: 'Maltese', native_name: 'Malti', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'mi-NZ', base_code: 'mi', name: 'Maori', native_name: 'Te Reo Māori', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'mr-IN', base_code: 'mr', name: 'Marathi', native_name: 'मराठी', script: 'Devanagari', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'mn-MN', base_code: 'mn', name: 'Mongolian', native_name: 'Монгол', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'ne-NP', base_code: 'ne', name: 'Nepali', native_name: 'नेपाली', script: 'Devanagari', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'nb-NO', base_code: 'nb', name: 'Norwegian', native_name: 'Norsk', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'or-IN', base_code: 'or', name: 'Odia', native_name: 'ଓଡ଼ିଆ', script: 'Odia', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'ps-AF', base_code: 'ps', name: 'Pashto', native_name: 'پښتو', script: 'Arabic', rtl: true, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'fa-IR', base_code: 'fa', name: 'Persian', native_name: 'فارسی', script: 'Arabic', rtl: true, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'pl-PL', base_code: 'pl', name: 'Polish', native_name: 'Polski', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'pt-BR', base_code: 'pt', name: 'Portuguese', native_name: 'Português', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'pa-IN', base_code: 'pa', name: 'Punjabi', native_name: 'ਪੰਜਾਬੀ', script: 'Gurmukhi', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ro-RO', base_code: 'ro', name: 'Romanian', native_name: 'Română', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ru-RU', base_code: 'ru', name: 'Russian', native_name: 'Русский', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'sr-RS', base_code: 'sr', name: 'Serbian', native_name: 'Српски', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'si-LK', base_code: 'si', name: 'Sinhala', native_name: 'සිංහල', script: 'Sinhala', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'sk-SK', base_code: 'sk', name: 'Slovak', native_name: 'Slovenčina', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'sl-SI', base_code: 'sl', name: 'Slovenian', native_name: 'Slovenščina', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'so-SO', base_code: 'so', name: 'Somali', native_name: 'Soomaali', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'es-ES', base_code: 'es', name: 'Spanish', native_name: 'Español', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'su-ID', base_code: 'su', name: 'Sundanese', native_name: 'Basa Sunda', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'sw-KE', base_code: 'sw', name: 'Swahili', native_name: 'Kiswahili', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'sv-SE', base_code: 'sv', name: 'Swedish', native_name: 'Svenska', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ta-IN', base_code: 'ta', name: 'Tamil', native_name: 'தமிழ்', script: 'Tamil', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'te-IN', base_code: 'te', name: 'Telugu', native_name: 'తెలుగు', script: 'Telugu', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'th-TH', base_code: 'th', name: 'Thai', native_name: 'ไทย', script: 'Thai', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'tr-TR', base_code: 'tr', name: 'Turkish', native_name: 'Türkçe', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'uk-UA', base_code: 'uk', name: 'Ukrainian', native_name: 'Українська', script: 'Cyrillic', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'ur-PK', base_code: 'ur', name: 'Urdu', native_name: 'اردو', script: 'Arabic', rtl: true, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'uz-UZ', base_code: 'uz', name: 'Uzbek', native_name: 'Oʻzbek', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
  { code: 'vi-VN', base_code: 'vi', name: 'Vietnamese', native_name: 'Tiếng Việt', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: true, embedding_supported: true },
  { code: 'cy-GB', base_code: 'cy', name: 'Welsh', native_name: 'Cymraeg', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'xh-ZA', base_code: 'xh', name: 'Xhosa', native_name: 'isiXhosa', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'yi-DE', base_code: 'yi', name: 'Yiddish', native_name: 'ייִדיש', script: 'Hebrew', rtl: true, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'yo-NG', base_code: 'yo', name: 'Yoruba', native_name: 'Yorùbá', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: false, tts_web_supported: false, embedding_supported: true },
  { code: 'zu-ZA', base_code: 'zu', name: 'Zulu', native_name: 'isiZulu', script: 'Latin', rtl: false, ai_supported: true, stt_web_supported: true, tts_web_supported: false, embedding_supported: true },
];

const UI_TRANSLATIONS: Record<string, Record<string, string>> = {
  en: {
    dashboard: 'Dashboard',
    ingest: 'Knowledge Ingestion',
    documents: 'Document Library',
    catalyst: 'CATALYST AI',
    graph: 'Knowledge Graph',
    discovery: 'Forgotten Knowledge',
    decisions: 'Decision Intelligence',
    conflicts: 'Conflict Detection',
    analytics: 'Knowledge Analytics',
    team: 'Team & Organization',
    voiceSettings: 'Voice & Language',
    notifications: 'Notifications',
    settings: 'Profile & Settings',
    searchPlaceholder: 'Search organizational memory, documents, decisions...',
    welcome: 'Welcome',
    createAccount: 'Create Account',
    signInTitle: 'Sign in to your workspace',
    logout: 'Logout',
    deleteAccount: 'Delete User Account',
    deleteCompany: 'Delete Company',
  },
  ta: {
    dashboard: 'டாஷ்போர்டு',
    ingest: 'அறிவு பதிவேற்றம்',
    documents: 'ஆவண நூலகம்',
    catalyst: 'CATALYST AI',
    graph: 'அறிவு வரைபடம்',
    discovery: 'மறக்கப்பட்ட அறிவு',
    decisions: 'முடிவு நுண்ணறிவு',
    conflicts: 'முரண்பாடு கண்டறிதல்',
    analytics: 'அறிவு பகுப்பாய்வு',
    team: 'குழு & நிறுவனம்',
    voiceSettings: 'குரல் & மொழி',
    notifications: 'அறிவிப்புகள்',
    settings: 'சுயவிவரம் & அமைப்புகள்',
    searchPlaceholder: 'நிறுவன அறிவு, ஆவணங்கள், முடிவுகளைத் தேடுங்கள்...',
    welcome: 'வரவேற்கிறோம்',
    createAccount: 'கணக்கை உருவாக்கவும்',
    signInTitle: 'உங்கள் பணியிடத்தில் உள்நுழையவும்',
    logout: 'வெளியேறு',
    deleteAccount: 'பயனர் கணக்கை நீக்கு',
    deleteCompany: 'நிறுவனத்தை நீக்கு',
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    ingest: 'ज्ञान अपलोड',
    documents: 'दस्तावेज़ पुस्तकालय',
    catalyst: 'CATALYST AI',
    graph: 'ज्ञान ग्राफ़',
    discovery: 'भूला हुआ ज्ञान',
    decisions: 'निर्णय बुद्धिमत्ता',
    conflicts: 'विरोधाभास पहचान',
    analytics: 'ज्ञान विश्लेषण',
    team: 'टीम और संगठन',
    voiceSettings: 'आवाज़ और भाषा',
    notifications: 'सूचनाएं',
    settings: 'प्रोफ़ाइल और सेटिंग्स',
    searchPlaceholder: 'संगठनात्मक ज्ञान, दस्तावेज़, निर्णय खोजें...',
    welcome: 'स्वागत है',
    createAccount: 'खाता बनाएं',
    signInTitle: 'अपने कार्यक्षेत्र में साइन इन करें',
    logout: 'लॉगआउट',
    deleteAccount: 'उपयोगकर्ता खाता हटाएं',
    deleteCompany: 'कंपनी हटाएं',
  },
  te: {
    dashboard: 'డాష్‌బోర్డ్',
    catalyst: 'CATALYST AI',
    settings: 'ప్రొఫైల్ & సెట్టింగ్‌లు',
    welcome: 'స్వాగతం',
    createAccount: 'ఖాతా సృష్టించండి',
    signInTitle: 'మీ వర్క్‌స్పేస్‌లోకి సైన్ ఇన్ చేయండి',
    logout: 'లాగ్అవుట్',
  },
  ml: {
    dashboard: 'ഡാഷ്‌ബോർഡ്',
    catalyst: 'CATALYST AI',
    settings: 'പ്രൊഫൈലും ക്രമീകരണങ്ങളും',
    welcome: 'സ്വാഗതം',
    createAccount: 'അക്കൗണ്ട് സൃഷ്ടിക്കുക',
    signInTitle: 'നിങ്ങളുടെ വർക്ക്‌സ്‌പേസിൽ സൈൻ ഇൻ ചെയ്യുക',
    logout: 'ലോഗൗട്ട്',
  },
  kn: {
    dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    catalyst: 'CATALYST AI',
    settings: 'ಪ್ರೊಫೈಲ್ ಮತ್ತು ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    welcome: 'ಸ್ವಾಗತ',
    createAccount: 'ಖಾತೆ ರಚಿಸಿ',
    signInTitle: 'ನಿಮ್ಮ ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಸೈನ್ ಇನ್ ಮಾಡಿ',
    logout: 'ಲಾಗ್ ಔಟ್',
  },
  es: {
    dashboard: 'Panel Principal',
    ingest: 'Ingesta de Conocimiento',
    documents: 'Biblioteca de Documentos',
    catalyst: 'CATALYST IA',
    graph: 'Grafo de Conocimiento',
    discovery: 'Conocimiento Olvidado',
    decisions: 'Inteligencia de Decisiones',
    conflicts: 'Detección de Conflictos',
    analytics: 'Analítica de Conocimiento',
    team: 'Equipo y Organización',
    voiceSettings: 'Voz e Idioma',
    notifications: 'Notificaciones',
    settings: 'Perfil y Configuración',
    searchPlaceholder: 'Buscar en la memoria organizacional...',
    welcome: 'Bienvenido',
    createAccount: 'Crear Cuenta',
    signInTitle: 'Inicia sesión en tu espacio',
    logout: 'Cerrar sesión',
    deleteAccount: 'Eliminar cuenta de usuario',
    deleteCompany: 'Eliminar empresa',
  },
  fr: {
    dashboard: 'Tableau de bord',
    ingest: 'Ingestion de Connaissances',
    documents: 'Bibliothèque',
    catalyst: 'CATALYST IA',
    graph: 'Graphe de Connaissances',
    discovery: 'Savoir Oublié',
    decisions: 'Intelligence Décisionnelle',
    conflicts: 'Détection de Conflits',
    analytics: 'Analytique',
    team: 'Équipe & Organisation',
    voiceSettings: 'Voix & Langue',
    notifications: 'Notifications',
    settings: 'Profil & Paramètres',
    searchPlaceholder: 'Rechercher dans la mémoire organisationnelle...',
    welcome: 'Bienvenue',
    createAccount: 'Créer un compte',
    signInTitle: 'Connectez-vous à votre espace',
    logout: 'Déconnexion',
    deleteAccount: 'Supprimer le compte',
    deleteCompany: "Supprimer l'entreprise",
  },
  de: {
    dashboard: 'Dashboard',
    catalyst: 'CATALYST KI',
    settings: 'Profil & Einstellungen',
    welcome: 'Willkommen',
    createAccount: 'Konto erstellen',
    signInTitle: 'In Ihrem Arbeitsbereich anmelden',
    logout: 'Abmelden',
  },
  ar: {
    dashboard: 'لوحة التحكم',
    catalyst: 'CATALYST AI',
    settings: 'الملف الشخصي والإعدادات',
    welcome: 'مرحباً',
    createAccount: 'إنشاء حساب',
    signInTitle: 'تسجيل الدخول إلى مساحة العمل',
    logout: 'تسجيل الخروج',
  },
  zh: {
    dashboard: '仪表板',
    catalyst: 'CATALYST AI',
    settings: '个人资料与设置',
    welcome: '欢迎',
    createAccount: '创建账户',
    signInTitle: '登录到您的工作区',
    logout: '退出登录',
  },
  ja: {
    dashboard: 'ダッシュボード',
    catalyst: 'CATALYST AI',
    settings: 'プロフィールと設定',
    welcome: 'ようこそ',
    createAccount: 'アカウント作成',
    signInTitle: 'ワークスペースにサインイン',
    logout: 'ログアウト',
  },
  ko: {
    dashboard: '대시보드',
    catalyst: 'CATALYST AI',
    settings: '프로필 및 설정',
    welcome: '환영합니다',
    createAccount: '계정 만들기',
    signInTitle: '워크스페이스에 로그인',
    logout: '로그아웃',
  },
};

interface LanguageContextValue {
  languages: SupportedLanguage[];
  selectedLanguage: string;
  setSelectedLanguage: (code: string) => void;
  t: (key: string) => string;
  formatDate: (date: string | Date) => string;
  formatNumber: (num: number) => string;
  isRtl: boolean;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [languages, setLanguages] = useState<SupportedLanguage[]>(DEFAULT_SUPPORTED_LANGUAGES);
  const [selectedLanguage, setSelectedLanguageState] = useState<string>(
    () => localStorage.getItem('echo_language') || 'auto'
  );

  useEffect(() => {
    apiFetch<{ languages: SupportedLanguage[] }>('/languages/supported', {
      skipAuthRedirect: true,
    })
      .then((res) => {
        if (res.languages && res.languages.length > 0) {
          const map = new Map<string, SupportedLanguage>();
          DEFAULT_SUPPORTED_LANGUAGES.forEach((l) => map.set(l.code, l));
          res.languages.forEach((l) => map.set(l.code, l));
          setLanguages(Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name)));
        }
      })
      .catch(() => {});
  }, []);

  const setSelectedLanguage = (code: string) => {
    setSelectedLanguageState(code);
    localStorage.setItem('echo_language', code);
  };

  const baseCode = selectedLanguage === 'auto' ? 'en' : selectedLanguage.split('-')[0];
  const currentLangMeta = languages.find((l) => l.code === selectedLanguage);
  const isRtl = Boolean(currentLangMeta?.rtl);

  const t = (key: string): string => {
    return UI_TRANSLATIONS[baseCode]?.[key] || UI_TRANSLATIONS.en[key] || key;
  };

  const locale = selectedLanguage === 'auto' ? undefined : selectedLanguage;

  const formatDate = (date: string | Date) => {
    try {
      return new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(new Date(date));
    } catch {
      return String(date);
    }
  };

  const formatNumber = (num: number) => {
    try {
      return new Intl.NumberFormat(locale).format(num);
    } catch {
      return String(num);
    }
  };

  return (
    <LanguageContext.Provider
      value={{
        languages,
        selectedLanguage,
        setSelectedLanguage,
        t,
        formatDate,
        formatNumber,
        isRtl,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}

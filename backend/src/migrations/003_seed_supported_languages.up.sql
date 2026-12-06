-- =============================================================================
-- Migration 003: BCP-47 World Languages Registry
-- =============================================================================

INSERT INTO supported_languages
  (code, base_code, name, native_name, script, rtl, ai_supported, stt_web_supported, tts_web_supported, embedding_supported, sort_order)
VALUES
  ('en-US', 'en', 'English', 'English', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 1),
  ('ta-IN', 'ta', 'Tamil', 'தமிழ்', 'Tamil', FALSE, TRUE, TRUE, TRUE, TRUE, 2),
  ('hi-IN', 'hi', 'Hindi', 'हिन्दी', 'Devanagari', FALSE, TRUE, TRUE, TRUE, TRUE, 3),
  ('te-IN', 'te', 'Telugu', 'తెలుగు', 'Telugu', FALSE, TRUE, TRUE, TRUE, TRUE, 4),
  ('ml-IN', 'ml', 'Malayalam', 'മലയാളം', 'Malayalam', FALSE, TRUE, TRUE, TRUE, TRUE, 5),
  ('kn-IN', 'kn', 'Kannada', 'ಕನ್ನಡ', 'Kannada', FALSE, TRUE, TRUE, TRUE, TRUE, 6),
  ('bn-IN', 'bn', 'Bengali', 'বাংলা', 'Bengali', FALSE, TRUE, TRUE, TRUE, TRUE, 7),
  ('mr-IN', 'mr', 'Marathi', 'मराठी', 'Devanagari', FALSE, TRUE, TRUE, TRUE, TRUE, 8),
  ('gu-IN', 'gu', 'Gujarati', 'ગુજરાતી', 'Gujarati', FALSE, TRUE, TRUE, TRUE, TRUE, 9),
  ('pa-IN', 'pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'Gurmukhi', FALSE, TRUE, TRUE, TRUE, TRUE, 10),
  ('es-ES', 'es', 'Spanish', 'Español', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 11),
  ('fr-FR', 'fr', 'French', 'Français', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 12),
  ('de-DE', 'de', 'German', 'Deutsch', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 13),
  ('it-IT', 'it', 'Italian', 'Italiano', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 14),
  ('pt-BR', 'pt', 'Portuguese', 'Português', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 15),
  ('ar-SA', 'ar', 'Arabic', 'العربية', 'Arabic', TRUE, TRUE, TRUE, TRUE, TRUE, 16),
  ('zh-CN', 'zh', 'Chinese (Simplified)', '中文', 'Han', FALSE, TRUE, TRUE, TRUE, TRUE, 17),
  ('ja-JP', 'ja', 'Japanese', '日本語', 'Japanese', FALSE, TRUE, TRUE, TRUE, TRUE, 18),
  ('ko-KR', 'ko', 'Korean', '한국어', 'Hangul', FALSE, TRUE, TRUE, TRUE, TRUE, 19),
  ('ru-RU', 'ru', 'Russian', 'Русский', 'Cyrillic', FALSE, TRUE, TRUE, TRUE, TRUE, 20),
  ('tr-TR', 'tr', 'Turkish', 'Türkçe', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 21),
  ('id-ID', 'id', 'Indonesian', 'Bahasa Indonesia', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 22),
  ('vi-VN', 'vi', 'Vietnamese', 'Tiếng Việt', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 23),
  ('th-TH', 'th', 'Thai', 'ไทย', 'Thai', FALSE, TRUE, TRUE, TRUE, TRUE, 24),
  ('nl-NL', 'nl', 'Dutch', 'Nederlands', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 25),
  ('el-GR', 'el', 'Greek', 'Ελληνικά', 'Greek', FALSE, TRUE, TRUE, TRUE, TRUE, 26),
  ('he-IL', 'he', 'Hebrew', 'עברית', 'Hebrew', TRUE, TRUE, TRUE, TRUE, TRUE, 27),
  ('sw-KE', 'sw', 'Swahili', 'Kiswahili', 'Latin', FALSE, TRUE, TRUE, FALSE, TRUE, 28),
  ('pl-PL', 'pl', 'Polish', 'Polski', 'Latin', FALSE, TRUE, TRUE, TRUE, TRUE, 29),
  ('uk-UA', 'uk', 'Ukrainian', 'Українська', 'Cyrillic', FALSE, TRUE, TRUE, TRUE, TRUE, 30)
ON CONFLICT (code) DO NOTHING;


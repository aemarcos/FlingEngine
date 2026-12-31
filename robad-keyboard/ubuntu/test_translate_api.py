import unittest

from translate_api import build_translation_request, MAX_TEXT_CHARS


class TranslationRequestTests(unittest.TestCase):
    def test_valid_selected_text_is_mapped_to_local_engine_fields(self):
        result = build_translation_request({
            "text": "Hola mundo",
            "sourceLanguage": "auto",
            "targetLanguage": "en",
        })
        self.assertEqual(result, {
            "q": "Hola mundo",
            "source": "auto",
            "target": "en",
            "format": "text",
        })

    def test_source_and_target_language_are_validated(self):
        with self.assertRaises(ValueError):
            build_translation_request({"text": "Hola", "targetLanguage": "xx"})
        with self.assertRaises(ValueError):
            build_translation_request({"text": "Hola", "sourceLanguage": "xx", "targetLanguage": "en"})

    def test_empty_and_oversized_text_are_rejected(self):
        with self.assertRaises(ValueError):
            build_translation_request({"text": "   ", "targetLanguage": "en"})
        with self.assertRaises(ValueError):
            build_translation_request({"text": "x" * (MAX_TEXT_CHARS + 1), "targetLanguage": "en"})

    def test_non_object_payload_is_rejected(self):
        with self.assertRaises(ValueError):
            build_translation_request("not-json-object")


if __name__ == "__main__":
    unittest.main()

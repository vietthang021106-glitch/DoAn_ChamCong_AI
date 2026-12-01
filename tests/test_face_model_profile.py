import json
import os
from pathlib import Path
import unittest

import face_engine


ROOT = Path(__file__).resolve().parents[1]


class CloneModelProfileTests(unittest.TestCase):
    def test_finetuned_is_the_clone_default_and_profiles_are_isolated(self):
        manifest = json.loads((ROOT / 'models' / 'model_profiles.json').read_text(encoding='utf-8'))
        self.assertEqual(manifest['default_profile'], 'finetuned')
        profiles = manifest['profiles']
        self.assertEqual(set(profiles), {'finetuned', 'original'})
        self.assertNotEqual(profiles['finetuned']['gallery_database'], profiles['original']['gallery_database'])
        self.assertFalse(manifest['attendance_writes_enabled'])
        for name, profile in profiles.items():
            model_path = ROOT / profile['recognition_onnx']
            self.assertTrue(model_path.is_file(), name)
            self.assertEqual(profile['sha256'], face_engine.EXPECTED_MODEL_SHA256[name])
            self.assertEqual(len(profile['sha256']), 64)

    def test_active_profile_matches_environment_or_finetuned_default(self):
        expected = os.environ.get('FACE_MODEL', 'finetuned').strip().lower()
        self.assertIn(expected, {'finetuned', 'original'})
        self.assertEqual(face_engine.MODEL_PROFILE, expected)
        self.assertEqual(face_engine.EMBEDDING_DIMENSIONS, 512)
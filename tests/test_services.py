import io
import json
import os
from pathlib import Path
import socket
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import jsonschema
from studio import assist, sources
import build

ROOT=Path(__file__).resolve().parent.parent


class Distribution(unittest.TestCase):
    def test_files_match_sources(self):
        paths=list((ROOT/'releases').glob('*'))+[ROOT/'NAME_TAG.html']
        before={p:p.read_bytes() for p in paths}
        build.prepare()
        for p,content in before.items():
            self.assertEqual(p.read_bytes(),content,str(p))
    def test_examples_match_schema(self):
        schema=json.loads((ROOT/'schema/research.schema.json').read_text(encoding='utf-8'))
        jsonschema.Draft202012Validator.check_schema(schema)
        for example in (ROOT/'examples').glob('*.json'):
            jsonschema.validate(json.loads(example.read_text(encoding='utf-8')),schema)
    def test_provider_packages(self):
        core=(ROOT/'profiles/research.md').read_text(encoding='utf-8')
        for channel in ['ChatGPT','Claude','Manus','Genspark','Gemini']:
            filename=next((ROOT/'releases').glob(channel+'-*'))
            if channel=='Gemini':
                source=filename.read_text(encoding='utf-8')
            else:
                with ZipFile(filename) as z:
                    self.assertIsNone(z.testzip())
                    skill='nametag-research/SKILL.md'
                    if channel=='ChatGPT':
                        self.assertEqual(json.loads(z.read('plugin.json'))['name'],'nametag-research')
                        skill='skills/'+skill
                    source=z.read(skill).decode()
                    self.assertIn('name: nametag-research',source)
            self.assertIn(core,source)


class Sources(unittest.TestCase):
    def test_visible_text_only(self):
        content='<html><head><title>not evidence</title></head><body><script>fake statement</script><p>원문 <b>검토</b>   자료</p></body></html>'
        with patch.object(sources,'fetch',return_value=('text/html',content)):
            self.assertTrue(sources.check_quote('https://example.org','원문 검토 자료')['match'])
            for q in ('not evidence','fake statement','없는 주장'):
                self.assertFalse(sources.check_quote('https://example.org',q)['match'])
    def test_urls(self):
        for url in ['http://example.org','file:///tmp','https://localhost','https://user:x@a.org','https://a.org:8000','https://chatgpt.com/share/x','https://a.org\\example.org','https://x.local/']:
            with self.assertRaises(ValueError):sources.split_target(url)
    def test_invalid_address_set(self):
        for ip in ['127.0.0.1','192.168.0.1','169.254.169.254','::1','::ffff:127.0.0.1','224.0.0.1']:
            with patch.object(socket,'getaddrinfo',return_value=[(0,0,0,0,('1.1.1.1',443)),(0,0,0,0,(ip,443))]):
                with self.assertRaises(ValueError):sources.public_target('https://example.org/')
    def test_public_target_and_korean(self):
        with patch.object(socket,'getaddrinfo',return_value=[(0,0,0,0,('1.1.1.1',443))]):
            self.assertEqual(sources.public_target('https://example.org/가#x'),('example.org','1.1.1.1','/%EA%B0%80'))
    def test_no_redirect(self):
        with self.assertRaises(ValueError):sources.NoRedirect().redirect_request(None,None)
    def test_network_failure(self):
        with patch.object(sources,'fetch',side_effect=TimeoutError()):
            with self.assertRaisesRegex(ValueError,'직접'):sources.check_quote('https://example.org','실제 원문')
    def test_data_limits(self):
        from email.message import Message
        for code,typ,size in [(302,'text/html',10),(200,'application/pdf',20),(200,'text/html',sources.LIMIT+1)]:
            resp=io.BytesIO(b'a'*size)
            resp.headers=Message()
            resp.headers['Content-Type']=typ
            resp.status=code
            with self.assertRaises(ValueError):sources.read_body(resp)


class Model(unittest.TestCase):
    payload={'field':'포지셔닝','original':'','brief':['창업'],'evidence':[],'private':'must-not-leak'}
    def test_opt_in(self):
        with patch.dict(os.environ,{},clear=True),patch.object(assist,'send') as send:
            with self.assertRaises(ValueError):assist.suggest(self.payload)
            send.assert_not_called()
    def test_one_field(self):
        with patch.dict(os.environ,{'NAMETAG_OLLAMA_MODEL':'demo'},clear=True),patch.object(assist,'send',return_value='{"text":"제안"}') as send:
            self.assertEqual(assist.suggest(self.payload),{'text':'제안'})
            send.assert_called_once()
            self.assertNotIn('must-not-leak',send.call_args.args[2])
    def test_real_protocol_shapes_simulated(self):
        for env,attr,payload in [({'NAMETAG_OLLAMA_MODEL':'demo'},'HTTPConnection',{'message':{'content':'{"text":"A"}'}}),
                                 ({'NAMETAG_GEMINI_KEY':'key'},'HTTPSConnection',{'candidates':[{'content':{'parts':[{'text':'{"text":"A"}'}]}}]})]:
            with patch.dict(os.environ,env,clear=True),patch.object(assist.http.client,attr) as constructor:
                client=constructor.return_value
                r=client.getresponse.return_value.__enter__.return_value
                r.status=200;r.read.return_value=json.dumps(payload)
                self.assertEqual(assist.suggest(self.payload)['text'],'A')
                client.request.assert_called_once()
                self.assertNotIn('key',client.request.call_args.args[1])
    def test_no_retry(self):
        with patch.dict(os.environ,{'NAMETAG_OLLAMA_MODEL':'demo'}),patch.object(assist,'send',side_effect=TimeoutError()) as send:
            with self.assertRaises(ValueError):assist.suggest(self.payload)
            self.assertEqual(send.call_count,1)
    def test_bounded(self):
        with patch.dict(os.environ,{'NAMETAG_OLLAMA_MODEL':'demo'}),patch.object(assist,'send') as send:
            with self.assertRaises(ValueError):assist.suggest({**self.payload,'brief':['a'*200]})
            send.assert_not_called()


if __name__=='__main__':
    unittest.main()

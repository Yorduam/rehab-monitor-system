import hashlib
import os
import base64

SCENARIO = os.environ.get('FAKE_PYCADES', 'ok')
SIGNER_THUMB = os.environ.get('FAKE_SIGNER_THUMB', '')

CADESCOM_BASE64_TO_BINARY = 1
CADESCOM_CADES_BES = 1


class CertificateStatus:
    def __init__(self):
        self._flags = 0x1EF

    @property
    def CheckFlag(self):
        return self._flags

    @CheckFlag.setter
    def CheckFlag(self, value):
        if SCENARIO == 'checkflag-unsupported':
            raise AttributeError('CheckFlag is read-only')
        self._flags = value

    @property
    def Result(self):
        flags = self._flags
        if SCENARIO == 'expired' and flags & 0x002:
            return False
        if SCENARIO == 'untrusted' and flags & 0x001:
            return False
        if SCENARIO == 'revocation-unknown' and flags & 0x018:
            return False
        if SCENARIO == 'checkflag-unsupported':
            return False
        return True


class Certificate:
    def __init__(self, thumbprint=''):
        self.Thumbprint = thumbprint

    def Import(self, data):
        raw = base64.b64decode(data)
        self.Thumbprint = hashlib.sha1(raw).hexdigest().upper()

    def IsValid(self):
        return CertificateStatus()


class Signer:
    def __init__(self, thumbprint):
        self.Certificate = Certificate(thumbprint)


class Signers:
    def __init__(self, items):
        self._items = items

    @property
    def Count(self):
        return len(self._items)

    def Item(self, index):
        return self._items[index - 1]


class SignedData:
    def __init__(self):
        self.ContentEncoding = 0
        self.Content = ''
        self._signers = []

    def VerifyCades(self, signature, cades_type, detached=False):
        if self.ContentEncoding != CADESCOM_BASE64_TO_BINARY or cades_type != CADESCOM_CADES_BES or detached is not True:
            raise Exception('unexpected arguments (0x80070057)')
        if not self.Content or not signature:
            raise Exception('empty input (0x80070057)')
        if SCENARIO == 'bad-signature':
            raise Exception('Signature verification failed. (0x80091004)')
        if SCENARIO == 'revoked':
            raise RuntimeError('The certificate is revoked. (0x80092010)')
        count = 2 if SCENARIO == 'two-signers' else 1
        self._signers = [Signer(SIGNER_THUMB) for _ in range(count)]

    @property
    def Signers(self):
        return Signers(self._signers)


class _Version:
    MajorVersion = 5
    MinorVersion = 0
    BuildVersion = 13000


class About:
    Version = '2.0.15000'

    def CSPVersion(self, name, prov_type):
        return _Version()

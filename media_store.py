"""Image normalization and Filebase S3 storage for catalog photos."""
import base64
import binascii
import io
import os
import re
import secrets
from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image, ImageOps, UnidentifiedImageError

from server import Problem

MAX_INPUT = 2 * 1024 * 1024
MEDIA_ID = re.compile(r'[0-9a-f]{32}\.webp')


def normalize(encoded):
    if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_INPUT + 2) // 3):
        raise Problem('Choose an image no larger than 2 MiB.', 400)
    try:
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > MAX_INPUT:
            raise Problem('Choose an image no larger than 2 MiB.', 400)
        with Image.open(io.BytesIO(raw), formats=['JPEG', 'PNG', 'WEBP']) as image:
            if image.width * image.height > 16_000_000 or getattr(image, 'is_animated', False):
                raise Problem('Use a still image with at most 16 megapixels.', 400)
            photo = ImageOps.exif_transpose(image)
            photo.thumbnail((1600, 1600))
            photo = photo.convert('RGBA' if 'A' in photo.getbands() or 'transparency' in photo.info else 'RGB')
            output = io.BytesIO()
            photo.save(output, 'WEBP', quality=84)
            return output.getvalue()
    except (binascii.Error, UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        raise Problem('Choose a valid JPEG, PNG, or WebP image.', 400) from None


@lru_cache(maxsize=1)
def storage():
    key = os.environ.get('FILEBASE_ACCESS_KEY_ID')
    secret = os.environ.get('FILEBASE_SECRET_ACCESS_KEY')
    if not key or not secret:
        raise Problem('Image uploads are not configured yet.', 503)
    client = boto3.client('s3', endpoint_url='https://s3.filebase.com', region_name='us-east-1',
        aws_access_key_id=key, aws_secret_access_key=secret,
        config=Config(signature_version='s3v4', s3={'addressing_style':'path'},
                      request_checksum_calculation='when_required', response_checksum_validation='when_required',
                      connect_timeout=5, read_timeout=15, retries={'max_attempts':1}))
    return client, os.environ.get('FILEBASE_BUCKET', 'thetechshop-demo')


def upload(encoded):
    client, bucket = storage()
    body = normalize(encoded)
    name = secrets.token_hex(16) + '.webp'
    try:
        client.put_object(Bucket=bucket, Key='products/' + name, Body=body, ContentType='image/webp')
    except (BotoCoreError, ClientError):
        raise Problem('Image storage is temporarily unavailable.', 502) from None
    return '/media/' + name


def read(name):
    if not MEDIA_ID.fullmatch(name):
        raise Problem('Image not found.', 404)
    client, bucket = storage()
    try:
        response = client.get_object(Bucket=bucket, Key='products/' + name)
        with response['Body'] as stream:
            data = stream.read(MAX_INPUT + 1)
        if len(data) > MAX_INPUT or response.get('ContentType') != 'image/webp':
            raise Problem('Image not found.', 404)
        return data
    except ClientError as error:
        if error.response['Error']['Code'] in ('NoSuchKey', '404'):
            raise Problem('Image not found.', 404) from None
        raise Problem('Image storage is temporarily unavailable.', 502) from None
    except BotoCoreError:
        raise Problem('Image storage is temporarily unavailable.', 502) from None

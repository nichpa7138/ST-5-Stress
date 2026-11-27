interface WriteRequestBody {
  action?: 'register_member' | 'save_assessment';
  data?: Record<string, unknown>;
}

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelLikeResponse;
  json: (body: unknown) => void;
}

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzaLERrc0AyxPySM2zx8wkBLxXUvr-slIp-TjqOv250pCkXBCCGGIZ9gNQi8oRAShKxPg/exec';

export function getConfiguredAppsScriptUrl(): string {
  return (
    process.env.APPS_SCRIPT_URL?.trim() ||
    process.env.VITE_APPS_SCRIPT_URL?.trim() ||
    DEFAULT_APPS_SCRIPT_URL
  );
}

export async function forwardWriteToAppsScript(
  body: WriteRequestBody
): Promise<{ ok: boolean; status: number; payload: Record<string, unknown> }> {
  const scriptUrl = getConfiguredAppsScriptUrl();
  if (!scriptUrl) {
    return {
      ok: false,
      status: 501,
      payload: {
        error: 'APPS_SCRIPT_NOT_CONFIGURED',
        message: 'ยังไม่ได้ตั้งค่า APPS_SCRIPT_URL',
      },
    };
  }

  if (!body?.action || !body?.data) {
    return {
      ok: false,
      status: 400,
      payload: {
        error: 'INVALID_BODY',
        message: 'ข้อมูลคำขอไม่ครบถ้วน',
      },
    };
  }

  const response = await fetch(scriptUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      status: 502,
      payload: {
        error: 'INVALID_APPS_SCRIPT_RESPONSE',
        message:
          'Google Apps Script ตอบกลับไม่ถูกต้อง กรุณาตรวจสอบว่า Deploy Web App เป็น "Anyone" และใช้ URL ลงท้ายด้วย /exec',
      },
    };
  }

  if (parsed.status === 'error') {
    return {
      ok: false,
      status: 400,
      payload: {
        error: 'APPS_SCRIPT_ERROR',
        message: String(parsed.message || 'บันทึกข้อมูลลง Google Sheets ไม่สำเร็จ'),
      },
    };
  }

  return {
    ok: true,
    status: 200,
    payload: parsed,
  };
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      appsScriptConfigured: Boolean(getConfiguredAppsScriptUrl()),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  try {
    const parsedBody =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as WriteRequestBody)
        : ((req.body ?? {}) as WriteRequestBody);

    const result = await forwardWriteToAppsScript(parsedBody);
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'ไม่สามารถส่งข้อมูลไปยัง Google Apps Script ได้';
    res.status(502).json({ error: 'PROXY_ERROR', message });
  }
}

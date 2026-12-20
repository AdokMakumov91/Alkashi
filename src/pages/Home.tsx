import { FormEvent, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { isConfigured } from '../lib/supabase';
import banner from '../assets/banner.jpg';

export default function Home() {
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const siteUrl = window.location.origin;

  // QR в белом квадрате баннера ведёт на главную страницу сайта: гость попадает сюда и вводит код комнаты.
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(siteUrl, {
      width: 600,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#140f24', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [siteUrl]);

  const go = (e: FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) window.location.assign(`/join/${c}`);
  };

  return (
    <div className="page center home-page">
      <div className="hero">
        <img className="hero-img" src={banner} alt="Кто первым поднимет бокал с боссом?" />
        {qr && (
          <div className="hero-qr">
            <img src={qr} alt={`QR-код со ссылкой на сайт ${siteUrl}`} />
          </div>
        )}
      </div>

      <div className="card home">
        <h1 className="sr-only">Кто первый выпьет с боссом</h1>
        <p className="muted">Многопользовательская игра: ведущий показывает QR, гости тапают на телефонах.</p>

        {!isConfigured && (
          <div className="note warn">
            Supabase не подключён: заполните <code>.env.local</code> (см. README). Пока доступен только демо-режим.
          </div>
        )}

        <a className="btn primary big" href="/host">
          Я ведущий
        </a>

        <form onSubmit={go} className="code-form">
          <input
            placeholder="Код комнаты"
            value={code}
            maxLength={10}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            aria-label="Код комнаты"
          />
          <button className="btn ghost">Войти как гость</button>
        </form>

        <a className="btn link" href="/demo">
          Демо-режим (без сервера, с ботами)
        </a>
      </div>
    </div>
  );
}

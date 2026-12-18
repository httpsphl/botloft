//! Sending e-mail goes through here, so tests read an outbox instead of
//! talking to a mail server (spec 27.2).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use lettre::message::MultiPart;
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};

use crate::config::{self, Smtp};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mail {
    pub to: String,
    /// Who an answer goes to, when that is not the sender.
    pub reply_to: Option<String>,
    pub subject: String,
    /// The plain text version.
    pub body: String,
    /// The same message drawn, for the clients that show HTML.
    pub html: String,
}

/// Mail kept in memory, for tests.
#[derive(Clone, Default)]
pub struct Outbox {
    mails: Arc<Mutex<Vec<Mail>>>,
    /// Shared by the clones, so a test can break the mailer after signing in.
    broken: Arc<AtomicBool>,
    /// The same for a mail server that never answers.
    stalled: Arc<AtomicBool>,
}

impl Outbox {
    /// An outbox whose mail never goes, to see what the server does then.
    pub fn broken() -> Self {
        let outbox = Self::default();
        outbox.break_it();
        outbox
    }

    /// From now on no mail goes.
    pub fn break_it(&self) {
        self.broken.store(true, Ordering::Relaxed);
    }

    /// From now on a send never finishes, like a mail server that never answers.
    pub fn stall(&self) {
        self.stalled.store(true, Ordering::Relaxed);
    }

    pub fn sent(&self) -> Vec<Mail> {
        self.mails
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }
}

pub struct SmtpMailer {
    transport: AsyncSmtpTransport<Tokio1Executor>,
    from: String,
}

impl SmtpMailer {
    pub fn new(smtp: &Smtp) -> anyhow::Result<Self> {
        let password = config::secret(
            smtp.password_file.as_deref(),
            config::SMTP_PASSWORD_VAR,
            "smtp password",
        )?;
        let builder = if smtp.port == 465 {
            AsyncSmtpTransport::<Tokio1Executor>::relay(&smtp.host)?
        } else {
            AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&smtp.host)?
        };
        let transport = builder
            .port(smtp.port)
            .credentials(Credentials::new(smtp.user.clone(), password))
            .build();
        Ok(Self {
            transport,
            from: smtp.from.clone(),
        })
    }

    async fn send(&self, mail: &Mail) -> anyhow::Result<()> {
        let mut builder = Message::builder()
            .from(self.from.parse()?)
            .to(mail.to.parse()?);
        if let Some(reply_to) = &mail.reply_to {
            builder = builder.reply_to(reply_to.parse()?);
        }
        let message =
            builder
                .subject(mail.subject.as_str())
                .multipart(MultiPart::alternative_plain_html(
                    mail.body.clone(),
                    mail.html.clone(),
                ))?;
        self.transport.send(message).await?;
        Ok(())
    }
}

/// The mail did not go. Nothing more: a mail server may repeat the address.
#[derive(Debug)]
pub struct SendFailed;

pub enum Mailer {
    Smtp(Box<SmtpMailer>),
    Outbox(Outbox),
}

impl Mailer {
    pub async fn send(&self, mail: Mail) -> Result<(), SendFailed> {
        match self {
            Self::Outbox(outbox) if outbox.stalled.load(Ordering::Relaxed) => {
                std::future::pending().await
            }
            Self::Outbox(outbox) if outbox.broken.load(Ordering::Relaxed) => Err(SendFailed),
            Self::Outbox(outbox) => {
                outbox
                    .mails
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner())
                    .push(mail);
                Ok(())
            }
            Self::Smtp(smtp) => smtp.send(&mail).await.map_err(|_| {
                // Nothing of the error: a mail server may repeat the address.
                tracing::error!("sending an e-mail failed");
                SendFailed
            }),
        }
    }
}

"use client";

import { useRef, useEffect } from "react";
import IMask from "imask";
import { useForm, Controller } from "react-hook-form";
import Button from "../Button/Button";
import styles from "./Form.module.css";
import remarkBreaks from "remark-breaks";
import ReactMarkdown from "react-markdown";
import { useModal } from "@/context/ModalContext";
import { sendGTMEvent } from "@next/third-parties/google";

const Form = ({
  form,
  button,
  confidentialText,
  feedback,
  className,
  loaderText,
  locale,
}) => {
  const phoneInputRef = useRef(null);
  const { openModal, setSending, setIsForm } = useModal();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
    setValue,
  } = useForm({
    defaultValues: {
      name: "",
      phone: "",
    },
  });

  // Дозволяємо тільки цифри та знак +
  const handlePhoneBeforeInput = (e) => {
    if (e.data && !/^[0-9+]$/.test(e.data)) {
      e.preventDefault();
    }
  };

  // Фільтрація вставленого тексту
  const handlePhonePaste = (e) => {
    e.preventDefault();

    const pastedText = e.clipboardData.getData("text").replace(/[^0-9+]/g, "");

    const input = e.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;

    const newValue =
      input.value.slice(0, start) + pastedText + input.value.slice(end);

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    ).set;

    nativeInputValueSetter.call(input, newValue);

    input.dispatchEvent(new Event("input", { bubbles: true }));
  };

  // Захист від перетягування тексту
  const handlePhoneDrop = (e) => {
    e.preventDefault();

    const droppedText = e.dataTransfer.getData("text").replace(/[^0-9+]/g, "");

    const input = e.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;

    const newValue =
      input.value.slice(0, start) + droppedText + input.value.slice(end);

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    ).set;

    nativeInputValueSetter.call(input, newValue);

    input.dispatchEvent(new Event("input", { bubbles: true }));
  };

  useEffect(() => {
    const input = phoneInputRef.current;
    if (!input) return;

    let mask = null;

    const handleInput = () => {
      // Якщо маска вже активована — не вимикаємо її
      if (mask) return;

      const rawValue = input.value;
      const digits = rawValue.replace(/\D/g, "");

      let phoneDigits = null;

      // Початок з 0
      if (digits.startsWith("0")) {
        phoneDigits = digits;
      }

      // Початок з +38
      else if (rawValue.startsWith("+38")) {
        phoneDigits = digits.slice(2);
      }

      // Початок з 38
      else if (digits.startsWith("38")) {
        phoneDigits = digits.slice(2);
      }

      if (phoneDigits === null) return;

      // Активуємо маску
      mask = IMask(input, {
        mask: "+38 (000) 000-00-00",
        lazy: false,
      });

      mask.on("accept", () => {
        setValue("phone", mask.value, {
          shouldValidate: true,
          shouldDirty: true,
        });
      });

      // Підставляємо введені цифри після +38
      mask.value = `+38 (${phoneDigits}`;

      setValue("phone", mask.value, {
        shouldValidate: true,
        shouldDirty: true,
      });
    };

    input.addEventListener("input", handleInput);

    return () => {
      input.removeEventListener("input", handleInput);

      if (mask) {
        mask.destroy();
      }
    };
  }, [setValue]);

  const getUtmParams = () => {
    const cookies = document.cookie.split("; ");

    const result = {
      utm_source: "",
      utm_medium: "",
      utm_campaign: "",
      utm_term: "",
      utm_content: "",
    };

    cookies.forEach((cookie) => {
      const separatorIndex = cookie.indexOf("=");

      if (separatorIndex === -1) return;

      const key = cookie.slice(0, separatorIndex);
      const value = cookie.slice(separatorIndex + 1);

      if (key.startsWith("utm_") && key in result) {
        try {
          result[key] = decodeURIComponent(value);
        } catch {
          result[key] = value;
        }
      }
    });

    return result;
  };

  const onSubmit = async (data) => {
    const utm = getUtmParams();

    setSending(true);
    setIsForm(true);

    openModal({ loaderText });

    // ОКРЕМИЙ ЗАПИТ ДО CRM
    fetch("/api/crm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: data.name,
        phone: data.phone,
        lang: locale === "en" ? "en" : "ua",
        utm_source: utm.utm_source,
        utm_medium: utm.utm_medium,
        utm_campaign: utm.utm_campaign,
        utm_term: utm.utm_term,
        utm_content: utm.utm_content,
      }),
    })
      .then(async (response) => {
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "CRM API error");
        }

        console.log("CRM: form successfully sent");
      })
      .catch((error) => {
        console.error("CRM error:", error);
      });

    // ВІДПРАВЛЕННЯ В TELEGRAM — БЕЗ ЗМІН
    try {
      const response = await fetch("/api/telegram", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: data.name,
          phone: data.phone,
          utm_source: utm.utm_source,
          utm_medium: utm.utm_medium,
          utm_campaign: utm.utm_campaign,
          utm_term: utm.utm_term,
          utm_content: utm.utm_content,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to send");
      }

      sendGTMEvent({
        event: "generate_lead",
        form_name: "contacts",
      });

      reset();
    } catch (error) {
      console.error("Telegram error:", error);
    } finally {
      setSending(false);
    }
  };

  const privacyUrl = locale === "en" ? "/en/privacy" : "/privacy";

  return (
    <div className={`${styles.wrapper} ${className || ""}`}>
      <form onSubmit={handleSubmit(onSubmit)} autoComplete="off">
        {form.map((item) => (
          <Controller
            key={item.id}
            name={item.type}
            control={control}
            rules={{
              required: {
                value: true,
                message: item.emptyDataErr,
              },
              validate:
                item.type === "name"
                  ? (value) =>
                      /^[\p{L}\s'-]+$/u.test(value.trim()) ||
                      item.unvalidDataErr
                  : undefined,
            }}
            render={({ field }) => (
              <div className={styles.inputWrapper}>
                <input
                  {...field}
                  type={item.type === "phone" ? "tel" : "text"}
                  onBeforeInput={
                    item.type === "phone" ? handlePhoneBeforeInput : undefined
                  }
                  onPaste={item.type === "phone" ? handlePhonePaste : undefined}
                  onDrop={item.type === "phone" ? handlePhoneDrop : undefined}
                  autoComplete="off"
                  className={styles.input}
                  placeholder=" "
                  id={item.type}
                  ref={(el) => {
                    field.ref(el);

                    if (item.type === "phone") {
                      phoneInputRef.current = el;
                    }
                  }}
                  style={{
                    borderBottom: errors[item.type] ? "2px solid red" : "",
                    color: feedback ? "var(--black)" : "",
                  }}
                />

                <label
                  htmlFor={item.type}
                  className={styles.floatingLabel}
                  style={{
                    color: feedback ? "var(--black)" : "",
                  }}
                >
                  {item.placeholder}
                </label>

                <p className={styles.errorMessage}>
                  {errors[item.type]?.message || "\u00A0"}
                </p>
              </div>
            )}
          />
        ))}

        <Button
          title={button}
          form
          className={feedback ? styles.feedbackButton : styles.button}
        />

        <ReactMarkdown
          remarkPlugins={[remarkBreaks]}
          components={{
            p: ({ children }) => <p className={styles.subtitle}>{children}</p>,
            strong: ({ children }) => (
              <a
                href={privacyUrl}
                className={styles.link}
                style={{
                  borderBottom: feedback ? "0.1vw solid var(--secondary)" : "",
                  color: feedback ? "var(--secondary)" : "",
                  fontFamily: "var(--font-sofia), sans-serif",
                }}
              >
                {children}
              </a>
            ),
          }}
        >
          {confidentialText}
        </ReactMarkdown>
      </form>
    </div>
  );
};

export default Form;

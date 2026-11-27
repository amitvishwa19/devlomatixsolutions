import { useState, useCallback, useRef } from "react";



export const useAction = (
    action, options = {}
) => {
    const [fieldErrors, setFieldErrors] = useState(undefined);
    const [error, setError] = useState(undefined);
    const [data, setData] = useState(undefined);
    const [isLoading, setIsLoading] = useState(false);

    const optionsRef = useRef(options);
    optionsRef.current = options;

    const execute = useCallback(
        async (input, context) => {
            setIsLoading(true);

            try {
                const result = await action(input);

                if (!result) {
                    return;
                }

                setFieldErrors(result.fieldErrors);

                if (result.error) {
                    setError(result.error);
                    optionsRef.current.onError?.(result.error, context);
                }

                if (result.data) {
                    setData(result.data);
                    optionsRef.current.onSuccess?.(result.data, context);
                }
            } catch (err) {
                const errorMessage = err instanceof Error ? err.message : "Something went wrong";
                const isStaleActionError =
                    errorMessage.includes("unexpected response was received from the server") ||
                    errorMessage.includes("Failed to find Server Action");

                if (isStaleActionError && typeof window !== "undefined") {
                    try {
                        const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
                        const sessionData = sessionRes.ok ? await sessionRes.json() : null;
                        if (!sessionData?.user) {
                            window.location.href = "/login";
                            return;
                        }

                        const lastReload = Number(sessionStorage.getItem("devlomatix_action_reload_at") || 0);
                        if (Date.now() - lastReload > 15000) {
                            sessionStorage.setItem("devlomatix_action_reload_at", String(Date.now()));
                            window.location.reload();
                            return;
                        }
                    } catch (_) {}
                }

                setError(errorMessage);
                optionsRef.current.onError?.(errorMessage, context);
            } finally {
                setIsLoading(false);
                optionsRef.current.onComplete?.(context);
                optionsRef.current.onSettled?.(context);
            }
        },
        [action]
    );

    return {
        execute,
        fieldErrors,
        error,
        data,
        isLoading,
    };
};
# Keycloak with its build options baked in, so it starts faster and uses less memory than building at every start
FROM quay.io/keycloak/keycloak:26.8.4 AS builder
ENV KC_DB=postgres \
    KC_CACHE=local \
    KC_HEALTH_ENABLED=true \
    KC_FEATURES_DISABLED=ciba,device-flow,kerberos,impersonation
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.4
COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY fishtank-realm.json /opt/keycloak/data/import/
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized", "--import-realm"]

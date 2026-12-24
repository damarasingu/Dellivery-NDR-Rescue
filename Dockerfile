FROM node:24-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --chown=node:node *.js *.json index.html style.css wakefit.wav ./
RUN mkdir /data && chown node:node /data /app
USER node
ENV HOST=0.0.0.0 PORT=3920 DB_PATH=/data/rescue.sqlite
EXPOSE 3920
CMD ["node","server.js"]
